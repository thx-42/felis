import type {
  ContainerCreateOptions,
  ContainerInspectInfo,
  EndpointsConfig,
  ImageInspectInfo,
} from "dockerode";

const composeImageLabel = "com.docker.compose.image";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What the person set on top of the image; the image's own part is dropped. */
function beyondImage(
  set: Record<string, string> | undefined,
  image: Record<string, string> | null | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(set ?? {}).filter(([key, value]) => image?.[key] !== value),
  );
}

/** Each network the container is on, without the names Docker derived from its id. */
function endpointsOf(
  info: ContainerInspectInfo,
): [network: string, endpoint: EndpointsConfig[string]][] {
  return Object.entries(info.NetworkSettings.Networks).map(
    ([network, endpoint]) => [
      network,
      {
        Aliases: (endpoint.Aliases ?? []).filter(
          (alias: string) => !info.Id.startsWith(alias),
        ),
        ...(endpoint.Links && { Links: endpoint.Links }),
        ...(endpoint.IPAMConfig && { IPAMConfig: endpoint.IPAMConfig }),
      },
    ],
  );
}

export type Recreation = {
  options: ContainerCreateOptions;
  /** The networks to join before starting, after the one it is created on. */
  otherNetworks: [network: string, endpoint: EndpointsConfig[string]][];
};

/**
 * The same container on another image: ports, volumes, networks, variables and
 * compose's marks stay; what came from the old image comes from the new one.
 */
export function onImage(
  info: ContainerInspectInfo,
  oldImage: ImageInspectInfo,
  next: { ref: string; id: string },
): Recreation {
  const { Config: config } = info;
  const image = oldImage.Config;
  const [first, ...otherNetworks] = endpointsOf(info);
  const labels = beyondImage(config.Labels, image.Labels);
  if (composeImageLabel in labels) labels[composeImageLabel] = next.id;
  return {
    options: {
      name: info.Name.replace(/^\//, ""),
      Image: next.ref,
      Labels: labels,
      Env: config.Env.filter((line) => !(image.Env ?? []).includes(line)),
      ...(same(config.Cmd, image.Cmd) ? {} : { Cmd: config.Cmd }),
      ...(same(config.Entrypoint, image.Entrypoint) || !config.Entrypoint
        ? {}
        : { Entrypoint: config.Entrypoint }),
      ...(config.User === image.User ? {} : { User: config.User }),
      ...(config.WorkingDir === image.WorkingDir
        ? {}
        : { WorkingDir: config.WorkingDir }),
      ...(same(config.Healthcheck, image.Healthcheck) || !config.Healthcheck
        ? {}
        : { Healthcheck: config.Healthcheck }),
      ...(info.Id.startsWith(config.Hostname)
        ? {}
        : { Hostname: config.Hostname }),
      ...(config.ExposedPorts && { ExposedPorts: config.ExposedPorts }),
      HostConfig: info.HostConfig,
      ...(first && {
        NetworkingConfig: { EndpointsConfig: { [first[0]]: first[1] } },
      }),
    },
    otherNetworks,
  };
}
