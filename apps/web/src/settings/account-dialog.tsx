import { providerBrand } from "../models/provider-brand.ts";
import { KeyDialog } from "./account-key-dialog.tsx";
import type { MonthFigures } from "./account-model.ts";
import { SubscriptionDialog } from "./account-subscription-dialog.tsx";
import type { ProviderRow as RowData } from "./provider-rows.ts";

export type AccountDialogProps = {
  workspaceId: string;
  row: RowData;
  canEdit: boolean;
  month: MonthFigures;
  onClose: () => void;
};

export function AccountDialog(props: AccountDialogProps) {
  return providerBrand(props.row.provider.preset).subscription ? (
    <SubscriptionDialog {...props} />
  ) : (
    <KeyDialog {...props} />
  );
}
