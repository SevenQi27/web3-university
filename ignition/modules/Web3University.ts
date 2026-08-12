import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const YD = 10n ** 18n;

export default buildModule("Web3UniversityModule", (m) => {
  const admin = m.getAccount(0);

  const certificate = m.contract("CourseCertificate", [admin]);
  const mockUsdc = m.contract("MockUSDC", [admin], {
    after: [certificate],
  });
  const ydToken = m.contract("YDToken", [admin], { after: [mockUsdc] });
  const university = m.contract(
    "Web3University",
    [admin, ydToken, certificate, admin],
    { after: [ydToken] },
  );
  const faucet = m.contract("YDFaucet", [admin, ydToken, 20n * YD], {
    after: [university],
  });
  const demoCompletionOracle = m.contract(
    "DemoCompletionOracle",
    [university],
    { after: [faucet] },
  );

  const minterRole = m.staticCall(certificate, "MINTER_ROLE", [], undefined, {
    after: [demoCompletionOracle],
  });
  const grantMinter = m.call(
    certificate,
    "grantRole",
    [minterRole, university],
    { id: "GrantUniversityCertificateMinterRole", after: [minterRole] },
  );
  const completionOracleRole = m.staticCall(
    university,
    "COMPLETION_ORACLE_ROLE",
    [],
    undefined,
    { after: [grantMinter] },
  );
  const grantDemoOracle = m.call(
    university,
    "grantRole",
    [completionOracleRole, demoCompletionOracle],
    { id: "GrantDemoCompletionOracleRole", after: [completionOracleRole] },
  );
  const fundFaucet = m.call(ydToken, "transfer", [faucet, 200_000n * YD], {
    id: "FundYDFaucet",
    after: [grantDemoOracle],
  });

  const course1 = m.call(
    university,
    "requestCourse",
    [
      "Solidity 智能合约基础",
      "从状态变量、事件与权限控制开始，完成第一个可测试、可部署的课程购买合约。",
      "/course-media/solidity-intro.mp4",
      "/course-media/certificate-solidity.svg",
      4n * YD,
    ],
    { id: "SeedSolidityCourse", after: [fundFaucet] },
  );
  const activate1 = m.call(university, "setCourseStatus", [1n, 1], {
    id: "ActivateSolidityCourse",
    after: [course1],
  });

  const course2 = m.call(
    university,
    "requestCourse",
    [
      "DeFi 与 Uniswap 流动性",
      "理解 AMM、价格区间和流动性头寸，并在 Sepolia 创建 YD/WETH 与 YD/mUSDC 池。",
      "/course-media/uniswap-liquidity.mp4",
      "/course-media/certificate-defi.svg",
      4n * YD,
    ],
    { id: "SeedUniswapCourse", after: [activate1] },
  );
  const activate2 = m.call(university, "setCourseStatus", [2n, 1], {
    id: "ActivateUniswapCourse",
    after: [course2],
  });

  const course3 = m.call(
    university,
    "requestCourse",
    [
      "Chainlink 预言机工程",
      "使用 Chainlink Functions 验证链下结课结果，再由课程合约铸造链上 ERC-721 证书。",
      "/course-media/chainlink-oracle.mp4",
      "/course-media/certificate-oracle.svg",
      4n * YD,
    ],
    { id: "SeedChainlinkCourse", after: [activate2] },
  );
  m.call(university, "setCourseStatus", [3n, 1], {
    id: "ActivateChainlinkCourse",
    after: [course3],
  });

  return {
    ydToken,
    certificate,
    university,
    faucet,
    mockUsdc,
    demoCompletionOracle,
  };
});
