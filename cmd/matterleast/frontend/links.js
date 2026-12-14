// Restrict bare addresses to hosts with a path to avoid turning filenames into links.
const address = /(?:^|[\s(\[])([a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?::\d{1,5})?\/[^\s<>"'\])]+)/giu;

export function bareLinks(text) {
  const links = [];
  for (const match of text.matchAll(address)) {
    const label = match[1].replace(/[,.!?;:]+$/, "");
    const start = match.index + match[0].length - match[1].length;
    const href = "https://" + label;
    if (URL.canParse(href)) links.push({start, label, href});
  }
  return links;
}

export function linkBareAddresses(fragment) {
  if (!fragment.textContent.includes("/")) return;
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.data.includes("/") && !node.parentElement?.closest("a, pre, code")) nodes.push(node);
  }
  for (const node of nodes) {
    const links = bareLinks(node.data);
    if (!links.length) continue;
    const parts = [];
    let offset = 0;
    for (const {start, label, href} of links) {
      const link = document.createElement("a");
      link.textContent = label;
      link.href = href;
      parts.push(node.data.slice(offset, start), link);
      offset = start + label.length;
    }
    node.replaceWith(...parts, node.data.slice(offset));
  }
}
