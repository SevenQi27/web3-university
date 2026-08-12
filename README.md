# Web3 University

一个以 Sepolia 为教学环境的无 MySQL 课程 DApp。课程、角色、购买、评论、用户名、完课状态与证书归属都写入合约；视频与证书图片由静态对象存储承载，The Graph 按事件构建查询视图。

![Web3 大学整体架构](docs/web3-university-architecture.png)

## 已实现

- `YDToken`：固定发行 1,000 万枚 YD 的 ERC-20。
- `YDFaucet`：每个测试钱包一次领取 20 YD。
- `Web3University`：讲师申请/审批、课程上架审核、4 YD `approve + buy`、购买记录、链上评论、链上用户名、完课确认。
- `CourseCertificate`：完课后铸造 ERC-721，证书 JSON 元数据直接使用链上 `data:` URI。
- `CourseCompletionOracle`：Chainlink Functions 适配器及模拟路由测试。
- `DemoCompletionOracle`：Chainlink Functions 停服后的 Sepolia 可运行回退，仅用于教学演示，不代表去中心化预言机证明。
- Uniswap v3 脚本：创建 YD/WETH、YD/mUSDC 0.3% 池并铸造流动性头寸。
- Privy React 前端：嵌入式钱包登录、领取 YD、购买、学习、评论、用户名签名、证书、讲师和管理员工作台。
- The Graph：8 类合约事件的实体映射、codegen 与 WASM 构建。
- AWS Amplify：生产分支和静态资源已发布。

## 验证

```bash
npm install
npm test
npm run frontend:build
npm run subgraph:build
npm run subgraph:query
npm run verify:sepolia:live
```

当前合约测试共 9 个，覆盖角色、购买授权、评论、用户名、ERC-721、Chainlink 回调与演示预言机。

## 部署顺序

```bash
# 1. Sepolia 核心合约与三门种子课程
npm run deploy:sepolia

# 如果旧版并行部署曾报 delegated account in-flight limit，使用恢复命令
# 它会使用当前字节码，把所有交易严格串行发送
npm run deploy:sepolia:resume

# 2. 写入前端公开配置和 subgraph 合约地址
PRIVY_APP_ID=... SEPOLIA_RPC_URL=... npm run configure:deployment

# 3. 创建 Uniswap v3 两个流动性池
npm run uniswap:create

# 4. 编译并重新发布 AWS Amplify
npm run aws:deploy
```

Privy 委托账户一次只允许一笔在途交易。本项目的 Ignition 模块已显式串行化；
`deploy:sepolia:resume` 固定使用与 Ignition CLI 相同的 `production` 编译配置，
避免默认未优化构建触发 `Artifact bytecodes have been changed`。不要删除
`ignition/deployments/chain-11155111` 后重跑。第一次失败时部署的证书合约
已保留在链上但从本地恢复状态中清除，恢复命令会部署正式优化版本。

The Graph Studio 发布还需要工作区创建的 subgraph slug 与 deploy key：

```bash
cd subgraph
npx graph auth
npm run deploy
```

`graph auth` 会隐藏输入并提示粘贴 Studio Deploy Key；首个部署版本标签为
`v0.1.0`，Studio slug 为 `web-3-university-sepolia`。

## 当前线上地址

- AWS Amplify：<https://main.d2hyi7q7p2mj50.amplifyapp.com>
- 网络：Sepolia，chain ID `11155111`
- Privy App ID：`cmspoiy6601x40bjxcz7ige3u`
- The Graph Studio：<https://thegraph.com/studio/subgraph/web-3-university-sepolia>
- The Graph 查询端点：<https://api.studio.thegraph.com/query/1757720/web-3-university-sepolia/v0.1.0>
- 大学合约：[0xcED535CC84032090E2391Cf702312AE6005a552C](https://sepolia.etherscan.io/address/0xcED535CC84032090E2391Cf702312AE6005a552C)
- YD：[0xf6025B2BFd8036F006de6B1514a1f0EE3F4E855B](https://sepolia.etherscan.io/address/0xf6025B2BFd8036F006de6B1514a1f0EE3F4E855B)
- ERC-721 证书：[0x8909f3e99E42575Bb76E733c82614EA6CD8fc658](https://sepolia.etherscan.io/address/0x8909f3e99E42575Bb76E733c82614EA6CD8fc658)
- YD 水龙头：[0xe00756E466FE2625541fe98C0ab270b286403BFf](https://sepolia.etherscan.io/address/0xe00756E466FE2625541fe98C0ab270b286403BFf)
- mUSDC：[0xcCA865d9Ff2887a5da03dD5a90691EB6a2C59cf5](https://sepolia.etherscan.io/address/0xcCA865d9Ff2887a5da03dD5a90691EB6a2C59cf5)
- 演示预言机：[0x19B9E7A827EE0676c4f4c7Ade208FC99B808932c](https://sepolia.etherscan.io/address/0x19B9E7A827EE0676c4f4c7Ade208FC99B808932c)
- YD/WETH Uniswap v3 池：[0x6cf0c90aEb6860fa289952E4D56AB239A3C52AbF](https://sepolia.etherscan.io/address/0x6cf0c90aEb6860fa289952E4D56AB239A3C52AbF)
- YD/mUSDC Uniswap v3 池：[0x6994da25f121a7C28194FCD9f8caAe6FcD8Dcfb2](https://sepolia.etherscan.io/address/0x6994da25f121a7C28194FCD9f8caAe6FcD8Dcfb2)

AWS The Graph 集成版发布作业 `#3` 已成功，生产构建包含 Privy App ID、Sepolia
合约地址、课程视频、SVG 证书素材、`/completion.json` 和 subgraph 查询端点。
线上页面已读取到三门激活课程，并在页脚展示 The Graph 索引状态。

## Chainlink 说明

Chainlink 官方文档显示 Functions 测试网服务已于 2026-06-15 停止，不能再把旧 Functions DON 当作可用生产依赖。本项目保留完整 Functions 合约与回调测试以满足原作业的技术路径，同时在真实 Sepolia 页面使用清楚标注的教学回退合约；后续正式方案应迁移到 Chainlink CRE。
