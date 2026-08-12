import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { encodeAbiParameters, parseEther, stringToHex } from "viem";

describe("Web3University", async function () {
  const { viem } = await network.create();

  async function deployFixture() {
    const [admin, teacher, student, outsider, treasury] =
      await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();

    const token = await viem.deployContract("YDToken", [
      admin.account.address,
    ]);
    const certificate = await viem.deployContract("CourseCertificate", [
      admin.account.address,
    ]);
    const university = await viem.deployContract("Web3University", [
      admin.account.address,
      token.address,
      certificate.address,
      treasury.account.address,
    ]);

    const minterRole = await certificate.read.MINTER_ROLE();
    await certificate.write.grantRole([minterRole, university.address], {
      account: admin.account,
    });

    return {
      admin,
      teacher,
      student,
      outsider,
      treasury,
      publicClient,
      token,
      certificate,
      university,
    };
  }

  async function createActiveCourse(
    fixture: Awaited<ReturnType<typeof deployFixture>>,
  ) {
    const { admin, teacher, university } = fixture;

    await university.write.requestPublisher([], { account: teacher.account });
    await university.write.approvePublisher([teacher.account.address], {
      account: admin.account,
    });
    await university.write.requestCourse(
      [
        "Solidity 入门",
        "从状态变量到事件和测试网部署",
        "https://example.test/course-1.mp4",
        "https://example.test/certificate-1.svg",
        parseEther("4"),
      ],
      { account: teacher.account },
    );
    await university.write.setCourseStatus([1n, 1], {
      account: admin.account,
    });
  }

  it("部署固定总量 YD，并给管理员授予平台角色", async function () {
    const { admin, token, university } = await deployFixture();

    assert.equal(await token.read.symbol(), "YD");
    assert.equal(await token.read.totalSupply(), parseEther("10000000"));
    assert.equal(
      await token.read.balanceOf([admin.account.address]),
      parseEther("10000000"),
    );

    const publisherRole = await university.read.PUBLISHER_ROLE();
    const oracleRole = await university.read.COMPLETION_ORACLE_ROLE();
    assert.equal(
      await university.read.hasRole([publisherRole, admin.account.address]),
      true,
    );
    assert.equal(
      await university.read.hasRole([oracleRole, admin.account.address]),
      true,
    );
  });

  it("测试网水龙头每个钱包只能领取一次 20 YD", async function () {
    const { admin, student, token } = await deployFixture();
    const faucet = await viem.deployContract("YDFaucet", [
      admin.account.address,
      token.address,
      parseEther("20"),
    ]);
    await token.write.transfer([faucet.address, parseEther("100")], {
      account: admin.account,
    });

    await viem.assertions.emitWithArgs(
      faucet.write.claim([], { account: student.account }),
      faucet,
      "TokensClaimed",
      [student.account.address, parseEther("20")],
    );
    assert.equal(
      await token.read.balanceOf([student.account.address]),
      parseEther("20"),
    );

    await viem.assertions.revertWithCustomErrorWithArgs(
      faucet.write.claim([], { account: student.account }),
      faucet,
      "AlreadyClaimed",
      [student.account.address],
    );
  });

  it("老师申请并获批后，可以提交待审核课程", async function () {
    const fixture = await deployFixture();
    const { admin, teacher, university } = fixture;

    await viem.assertions.emit(
      university.write.requestPublisher([], { account: teacher.account }),
      university,
      "PublisherRequested",
    );
    assert.equal(
      await university.read.publisherApplications([teacher.account.address]),
      true,
    );

    await university.write.approvePublisher([teacher.account.address], {
      account: admin.account,
    });
    await viem.assertions.emitWithArgs(
      university.write.requestCourse(
        [
          "Solidity 入门",
          "状态、交易和事件",
          "ipfs://course-video",
          "ipfs://certificate-image",
          parseEther("4"),
        ],
        { account: teacher.account },
      ),
      university,
      "CourseRequested",
      [1n, teacher.account.address, parseEther("4"), "Solidity 入门"],
    );

    const course = await university.read.getCourse([1n]);
    assert.equal(course.publisher.toLowerCase(), teacher.account.address);
    assert.equal(course.price, parseEther("4"));
    assert.equal(course.status, 0);
  });

  it("购买必须先 approve，并按购买时价格转入金库", async function () {
    const fixture = await deployFixture();
    const { admin, student, treasury, token, university } = fixture;
    await createActiveCourse(fixture);

    await token.write.transfer([student.account.address, parseEther("20")], {
      account: admin.account,
    });

    await viem.assertions.revertWithCustomErrorWithArgs(
      university.write.buyCourse([1n], { account: student.account }),
      token,
      "ERC20InsufficientAllowance",
      [university.address, 0n, parseEther("4")],
    );

    await token.write.approve([university.address, parseEther("4")], {
      account: student.account,
    });
    await viem.assertions.emit(
      university.write.buyCourse([1n], { account: student.account }),
      university,
      "CoursePurchased",
    );

    assert.equal(
      await token.read.balanceOf([treasury.account.address]),
      parseEther("4"),
    );
    const purchase = await university.read.getPurchase([
      student.account.address,
      1n,
    ]);
    assert.equal(purchase.paidAmount, parseEther("4"));
    assert.ok(purchase.purchasedAt > 0n);

    await viem.assertions.revertWithCustomError(
      university.write.buyCourse([1n], { account: student.account }),
      university,
      "AlreadyPurchased",
    );
  });

  it("只有已购买课程的用户可以发布链上评论", async function () {
    const fixture = await deployFixture();
    const { admin, student, outsider, token, university } = fixture;
    await createActiveCourse(fixture);

    await viem.assertions.revertWithCustomError(
      university.write.addComment([1n, "还没买也想评论"], {
        account: outsider.account,
      }),
      university,
      "NotPurchased",
    );

    await token.write.transfer([student.account.address, parseEther("4")], {
      account: admin.account,
    });
    await token.write.approve([university.address, parseEther("4")], {
      account: student.account,
    });
    await university.write.buyCourse([1n], { account: student.account });
    await university.write.addComment([1n, "事件和状态讲得很清楚"], {
      account: student.account,
    });

    const comments = await university.read.getComments([1n]);
    assert.equal(comments.length, 1);
    assert.equal(comments[0].author.toLowerCase(), student.account.address);
    assert.equal(comments[0].content, "事件和状态讲得很清楚");
  });

  it("钱包交易可修改链上用户名", async function () {
    const { student, university } = await deployFixture();

    await viem.assertions.emitWithArgs(
      university.write.setUsername(["Seven"], { account: student.account }),
      university,
      "UsernameChanged",
      [student.account.address, "Seven"],
    );
    assert.equal(
      await university.read.usernames([student.account.address]),
      "Seven",
    );
  });

  it("预言机确认完课后，为购买者铸造唯一 ERC-721 证书", async function () {
    const fixture = await deployFixture();
    const { admin, student, token, university, certificate } = fixture;
    await createActiveCourse(fixture);

    await token.write.transfer([student.account.address, parseEther("4")], {
      account: admin.account,
    });
    await token.write.approve([university.address, parseEther("4")], {
      account: student.account,
    });
    await university.write.buyCourse([1n], { account: student.account });

    await viem.assertions.emit(
      university.write.confirmCompletion([student.account.address, 1n], {
        account: admin.account,
      }),
      university,
      "CourseCompleted",
    );

    assert.equal(
      (await certificate.read.ownerOf([1n])).toLowerCase(),
      student.account.address,
    );
    const purchase = await university.read.getPurchase([
      student.account.address,
      1n,
    ]);
    assert.equal(purchase.completed, true);
    assert.equal(purchase.certificateTokenId, 1n);

    const tokenURI = await certificate.read.tokenURI([1n]);
    assert.match(tokenURI, /^data:application\/json;base64,/);

    await viem.assertions.revertWithCustomError(
      university.write.confirmCompletion([student.account.address, 1n], {
        account: admin.account,
      }),
      university,
      "AlreadyCompleted",
    );
  });

  it("Chainlink Functions 回调完成状态后触发证书铸造", async function () {
    const fixture = await deployFixture();
    const { admin, student, token, university, certificate } = fixture;
    await createActiveCourse(fixture);

    await token.write.transfer([student.account.address, parseEther("4")], {
      account: admin.account,
    });
    await token.write.approve([university.address, parseEther("4")], {
      account: student.account,
    });
    await university.write.buyCourse([1n], { account: student.account });

    const router = await viem.deployContract("MockFunctionsRouter");
    const oracle = await viem.deployContract("CourseCompletionOracle", [
      router.address,
      admin.account.address,
      university.address,
      1n,
      stringToHex("fun-ethereum-sepolia-1", { size: 32 }),
      300_000,
      "https://example.test/completion",
    ]);
    const completionRole = await university.read.COMPLETION_ORACLE_ROLE();
    await university.write.grantRole([completionRole, oracle.address], {
      account: admin.account,
    });

    await oracle.write.requestMyCompletion([1n], {
      account: student.account,
    });
    const requestId = await router.read.lastRequestId();
    const pending = await oracle.read.pendingRequests([requestId]);
    assert.equal(pending[0].toLowerCase(), student.account.address);
    assert.equal(pending[1], 1n);

    const response = encodeAbiParameters([{ type: "uint256" }], [1n]);
    await viem.assertions.emit(
      router.write.fulfill([oracle.address, requestId, response, "0x"], {
        account: admin.account,
      }),
      oracle,
      "CompletionVerified",
    );

    assert.equal(
      (await certificate.read.ownerOf([1n])).toLowerCase(),
      student.account.address,
    );
  });

  it("Chainlink 服务不可用时，测试网演示预言机仍能跑通完课流程", async function () {
    const fixture = await deployFixture();
    const { admin, student, token, university, certificate } = fixture;
    await createActiveCourse(fixture);

    await token.write.transfer([student.account.address, parseEther("4")], {
      account: admin.account,
    });
    await token.write.approve([university.address, parseEther("4")], {
      account: student.account,
    });
    await university.write.buyCourse([1n], { account: student.account });

    const demoOracle = await viem.deployContract("DemoCompletionOracle", [
      university.address,
    ]);
    const completionRole = await university.read.COMPLETION_ORACLE_ROLE();
    await university.write.grantRole([completionRole, demoOracle.address], {
      account: admin.account,
    });
    await viem.assertions.emit(
      demoOracle.write.requestMyCompletion([1n], {
        account: student.account,
      }),
      demoOracle,
      "DemoCompletionConfirmed",
    );

    assert.equal(
      (await certificate.read.ownerOf([1n])).toLowerCase(),
      student.account.address,
    );
  });
});
