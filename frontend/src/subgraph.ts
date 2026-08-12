const subgraphQueryUrl = import.meta.env.VITE_SUBGRAPH_QUERY_URL?.trim();

export type SubgraphStatus = {
  courseCount: number;
  indexedBlock: number;
};

type StatusResponse = {
  data?: {
    _meta: { block: { number: number }; hasIndexingErrors: boolean };
    courses: Array<{ id: string }>;
  };
  errors?: Array<{ message: string }>;
};

export async function fetchSubgraphStatus(): Promise<SubgraphStatus | null> {
  if (!subgraphQueryUrl) return null;

  const response = await fetch(subgraphQueryUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query:
        "{ _meta { block { number } hasIndexingErrors } courses(first: 1000) { id } }",
    }),
  });
  if (!response.ok) throw new Error(`The Graph HTTP ${response.status}`);

  const payload = (await response.json()) as StatusResponse;
  if (payload.errors?.length) throw new Error(payload.errors[0].message);
  if (!payload.data || payload.data._meta.hasIndexingErrors) {
    throw new Error("The Graph indexing error");
  }

  return {
    courseCount: payload.data.courses.length,
    indexedBlock: payload.data._meta.block.number,
  };
}
