import { cached } from "~/lib/cached.server";

export interface GitHubRepo {
  name: string;
  description: string | null;
  url: string;
  stars: number;
  language: { name: string; color: string | null } | null;
}

export interface GitHubData {
  /** Pinned repositories, without Dubias. */
  repos: GitHubRepo[];
  dubiasStars: number | null;
}

interface GitHubResponse {
  data?: {
    user: {
      dubias: { stargazerCount: number } | null;
      pinnedItems: {
        nodes: Array<{
          name: string;
          description: string | null;
          url: string;
          stargazerCount: number;
          primaryLanguage: GitHubRepo["language"];
        }>;
      };
    } | null;
  };
  errors?: Array<{ message: string }>;
}

const QUERY = `
  query {
    user(login: "Ikaleio") {
      dubias: repository(name: "dubias") { stargazerCount }
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes {
          ... on Repository {
            name
            description
            url
            stargazerCount
            primaryLanguage { name color }
          }
        }
      }
    }
  }
`;

async function queryGitHub(): Promise<GitHubData> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is not set");

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "ikaleio-homepage",
    },
    body: JSON.stringify({ query: QUERY }),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);

  const { data, errors }: GitHubResponse = await res.json();
  if (errors?.length || !data?.user) {
    throw new Error(errors?.map((error) => error.message).join("; ") || "User not found");
  }

  const { dubias, pinnedItems } = data.user;
  return {
    dubiasStars: dubias?.stargazerCount ?? null,
    // Dubias has its own section. The rest mirrors the GitHub profile, so curation happens there.
    repos: pinnedItems.nodes
      .filter((repo) => repo.name !== "dubias")
      .map((repo) => ({
        name: repo.name,
        description: repo.description,
        url: repo.url,
        stars: repo.stargazerCount,
        language: repo.primaryLanguage,
      })),
  };
}

export const fetchGitHubData = cached<GitHubData>("GitHub data", queryGitHub, {
  repos: [],
  dubiasStars: null,
});
