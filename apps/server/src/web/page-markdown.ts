import { isProbablyReaderable, Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { parse, serialize } from "parse5";
import TurndownService from "turndown";

type MarkdownElement = {
  innerHTML: string;
  textContent: string | null;
  querySelectorAll(selector: string): Iterable<MarkdownElement>;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  remove(): void;
};

type MarkdownDocument = {
  title: string;
  body: MarkdownElement;
  querySelector(selector: string): MarkdownElement | null;
};

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});

const removedSelector = "script, style, noscript, iframe, svg";
/** The least share of the page's text an article keeps to be trusted. */
const minShare = 0.3;
/** What surrounds a page's content, dropped when it is not an article. */
const chromeSelector = "nav, header, footer, aside, form, [role=navigation]";

function clean(root: MarkdownElement, baseUrl: string): void {
  for (const node of root.querySelectorAll(removedSelector)) node.remove();
  for (const link of root.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href");
    if (href !== null && URL.canParse(href, baseUrl)) {
      link.setAttribute("href", new URL(href, baseUrl).href);
    }
  }
}

function pageTitle(
  articleTitle: string | null | undefined,
  documentTitle: string,
): string | undefined {
  const title = (articleTitle ?? "").trim() || documentTitle.trim();
  return title === "" ? undefined : title;
}

export function htmlToMarkdown(
  html: string,
  url: string,
): { title: string | undefined; markdown: string } {
  // linkedom drops what is outside a written <html><body>: parse5 adds the
  // implied tags first, as a browser does.
  const parsed = parseHTML(serialize(parse(html))) as unknown as {
    document: MarkdownDocument;
  };
  const { document } = parsed;
  const documentTitle = document.title;
  // Readability changes the document: keep the page's content first.
  const scope = document.querySelector("main") ?? document.body;
  const pageHtml = scope.innerHTML;
  const pageText = (scope.textContent ?? "").trim().length;
  const article = isProbablyReaderable(document as never)
    ? new Readability(document as never).parse()
    : null;
  // On a list or a home page, Readability keeps a footer: too little text.
  if (article?.content && (article.length ?? 0) >= pageText * minShare) {
    document.body.innerHTML = article.content;
  } else {
    document.body.innerHTML = pageHtml;
    for (const node of document.body.querySelectorAll(chromeSelector)) {
      node.remove();
    }
  }
  clean(document.body, url);
  return {
    title: pageTitle(article?.title, documentTitle),
    markdown: turndown.turndown(document.body.innerHTML),
  };
}
