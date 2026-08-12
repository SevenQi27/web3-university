import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PrivyProvider } from "@privy-io/react-auth";
import { sepolia } from "viem/chains";

import App from "./App";
import "./styles.css";

const appId = import.meta.env.VITE_PRIVY_APP_ID?.trim();
const hasPrivyApp = Boolean(appId && !appId.includes("replace"));

function MissingPrivyConfiguration() {
  return (
    <main className="setup-screen">
      <div className="setup-card">
        <span className="eyebrow">DEPLOYMENT CHECK</span>
        <h1>前端已经构建，等待 Privy App ID</h1>
        <p>
          在 Privy Dashboard 创建应用，并把 <code>VITE_PRIVY_APP_ID</code>
          配置到构建环境后即可启用嵌入式钱包登录。
        </p>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {hasPrivyApp ? (
      <PrivyProvider
        appId={appId!}
        config={{
          supportedChains: [sepolia],
          defaultChain: sepolia,
          embeddedWallets: { ethereum: { createOnLogin: "all-users" } },
        }}
      >
        <App />
      </PrivyProvider>
    ) : (
      <MissingPrivyConfiguration />
    )}
  </StrictMode>,
);
