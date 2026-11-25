"use cache";
import { wordpressText } from "@/lib/wp-text";
import { getGraphqlUrl, wpGraphQL } from "@/lib/auth-server";
import SummaryImage from "@/components/SummaryImage";


const query = `
  query HomepageSummaries {
    posts(first: 10, where: { categoryName: "summary", status: PUBLISH }) {
      nodes {
        databaseId
        title
        excerpt
        featuredImage { node { sourceUrl altText } }
      }
    }
  }
`;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readImage(value: unknown, endpoint: string) {
  if (value === null) return null;
  if (!record(value)) throw new Error("Invalid featured image");
  const node = value.node;
  if (node === null) return null;
  if (!record(node) || (node.altText !== null && typeof node.altText !== "string") ||
      (node.sourceUrl !== null && typeof node.sourceUrl !== "string")) {
    throw new Error("Invalid media node");
  }
  if (!node.sourceUrl || !URL.canParse(node.sourceUrl)) return null;
  const url = new URL(node.sourceUrl);
  if (url.origin !== new URL(endpoint).origin || url.username || url.password ||
      !url.pathname.startsWith("/wp-content/uploads/")) return null;
  return { src: url.href, alt: node.altText ?? "" };
}

async function getSummaries() {
  const endpoint = getGraphqlUrl();
  if (!endpoint) return null;
  try {
    const { status, body } = await wpGraphQL<unknown>(endpoint, query);
    if (status < 200 || status >= 300 || !body ||
        (body.errors !== undefined && (!Array.isArray(body.errors) || body.errors.length > 0))){
        console.warn("GraphQL query failed", status, body); 
        return null;}
    const data = body.data;
    if (!record(data) || !record(data.posts) || !Array.isArray(data.posts.nodes)) {
      console.warn("GraphQL query returned unexpected data", data);
      return null;}
    return data.posts.nodes.map((node: unknown) => {
      if (!record(node) || typeof node.databaseId !== "number" || !Number.isSafeInteger(node.databaseId) ||
          typeof node.title !== "string" || typeof node.excerpt !== "string") {
        throw new Error("Invalid summary");
      }
      return {
        id: node.databaseId,
        title: wordpressText(node.title),
        excerpt: wordpressText(node.excerpt),
        image: readImage(node.featuredImage, endpoint),
      };
    });
  } catch(err) {
    console.warn("Error fetching summaries",err);
    return null;
  }
}

export default async function SummaryGrid() {
  const summaries = await getSummaries();
  if (!summaries) return <p className="text-slate-400">Summaries are temporarily unavailable.</p>;
  if (!summaries.length) return <p className="text-slate-400">No summaries have been published yet.</p>;
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {summaries.map(({ id, title, excerpt, image }) => (
        <article key={id} className="flex min-w-0 items-start gap-4 overflow-hidden p-4 sm:gap-5 sm:p-5 rounded-2xl border border-slate-800 bg-white/[0.025]">
          <SummaryImage key={image?.src} image={image} />
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="font-display text-xl sm:text-2xl font-semibold wrap-break-word">{title}</h2>
            <p className="text-sm leading-relaxed wrap-break-word text-slate-400">{excerpt}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
