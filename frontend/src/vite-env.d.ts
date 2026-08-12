/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PRIVY_APP_ID?: string;
  readonly VITE_SEPOLIA_RPC_URL?: string;
  readonly VITE_UNIVERSITY_ADDRESS?: string;
  readonly VITE_YD_TOKEN_ADDRESS?: string;
  readonly VITE_CERTIFICATE_ADDRESS?: string;
  readonly VITE_YD_FAUCET_ADDRESS?: string;
  readonly VITE_COMPLETION_ORACLE_ADDRESS?: string;
  readonly VITE_SUBGRAPH_QUERY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
