import { useCallback, useEffect, useMemo, useState } from "react";
import { usePrivy, useSignMessage, useWallets } from "@privy-io/react-auth";
import {
  formatEther,
  getAddress,
  parseEther,
  verifyMessage,
  zeroAddress,
  type Address,
  type Hash,
} from "viem";

import {
  certificateAddress,
  completionOracleAbi,
  completionOracleAddress,
  completionOracleMode,
  contractsConfigured,
  faucetAbi,
  faucetAddress,
  type ChainComment,
  type ChainCourse,
  type ChainPurchase,
  universityAbi,
  universityAddress,
  ydTokenAbi,
  ydTokenAddress,
} from "./contracts";
import {
  assetUrl,
  explorerAddress,
  explorerTx,
  publicClient,
  shortAddress,
  waitForSuccess,
  walletClientFor,
} from "./chain";
import { fetchSubgraphStatus, type SubgraphStatus } from "./subgraph";

type PurchaseMap = Record<string, ChainPurchase>;

const emptyPurchase: ChainPurchase = {
  paidAmount: 0n,
  purchasedAt: 0n,
  completed: false,
  certificateTokenId: 0n,
};

const statusLabel = ["待审核", "已上架", "已拒绝", "已下架"];

function errorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes("User rejected") || raw.includes("rejected the request")) {
    return "你取消了钱包签名";
  }
  if (raw.includes("ERC20InsufficientAllowance")) return "YD 授权额度不足";
  if (raw.includes("AlreadyPurchased")) return "你已经购买过这门课";
  if (raw.includes("AlreadyClaimed")) return "这个钱包已经领过测试 YD";
  return raw.split("\n")[0].slice(0, 180);
}

function App() {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const { wallets } = useWallets();
  const { signMessage } = useSignMessage();
  const wallet = wallets[0];
  const account = wallet ? getAddress(wallet.address) : undefined;

  const [courses, setCourses] = useState<ChainCourse[]>([]);
  const [purchases, setPurchases] = useState<PurchaseMap>({});
  const [comments, setComments] = useState<ChainComment[]>([]);
  const [selectedId, setSelectedId] = useState<bigint | null>(null);
  const [balance, setBalance] = useState(0n);
  const [username, setUsername] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [commentInput, setCommentInput] = useState("");
  const [hasClaimed, setHasClaimed] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPublisher, setIsPublisher] = useState(false);
  const [publisherPending, setPublisherPending] = useState(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [lastTx, setLastTx] = useState<Hash | null>(null);
  const [adminPublisher, setAdminPublisher] = useState("");
  const [adminCourseId, setAdminCourseId] = useState("");
  const [courseForm, setCourseForm] = useState({
    title: "",
    description: "",
    videoURI: "",
    certificateImageURI: "",
    price: "4",
  });
  const [subgraphStatus, setSubgraphStatus] =
    useState<SubgraphStatus | null>(null);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedId),
    [courses, selectedId],
  );
  const selectedPurchase = selectedId
    ? purchases[selectedId.toString()] || emptyPurchase
    : emptyPurchase;

  const refresh = useCallback(async () => {
    if (!contractsConfigured) return;

    const chainCourses = (await publicClient.readContract({
      address: universityAddress,
      abi: universityAbi,
      functionName: "getCourses",
    })) as unknown as ChainCourse[];
    setCourses(chainCourses);
    setSelectedId((current) => current ?? chainCourses[0]?.id ?? null);

    if (!account) {
      setPurchases({});
      setBalance(0n);
      setUsername("");
      setIsAdmin(false);
      setIsPublisher(false);
      return;
    }

    const [ydBalance, chainUsername, claimed, adminRole, publisherRole] =
      await Promise.all([
        publicClient.readContract({
          address: ydTokenAddress,
          abi: ydTokenAbi,
          functionName: "balanceOf",
          args: [account],
        }),
        publicClient.readContract({
          address: universityAddress,
          abi: universityAbi,
          functionName: "usernames",
          args: [account],
        }),
        publicClient.readContract({
          address: faucetAddress,
          abi: faucetAbi,
          functionName: "hasClaimed",
          args: [account],
        }),
        publicClient.readContract({
          address: universityAddress,
          abi: universityAbi,
          functionName: "DEFAULT_ADMIN_ROLE",
        }),
        publicClient.readContract({
          address: universityAddress,
          abi: universityAbi,
          functionName: "PUBLISHER_ROLE",
        }),
      ]);

    const [admin, publisher, pending, chainPurchases] = await Promise.all([
      publicClient.readContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "hasRole",
        args: [adminRole, account],
      }),
      publicClient.readContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "hasRole",
        args: [publisherRole, account],
      }),
      publicClient.readContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "publisherApplications",
        args: [account],
      }),
      Promise.all(
        chainCourses.map((course) =>
          publicClient.readContract({
            address: universityAddress,
            abi: universityAbi,
            functionName: "getPurchase",
            args: [account, course.id],
          }),
        ),
      ),
    ]);

    setBalance(ydBalance);
    setUsername(chainUsername);
    setUsernameInput(chainUsername);
    setHasClaimed(claimed);
    setIsAdmin(admin);
    setIsPublisher(publisher);
    setPublisherPending(pending);
    setPurchases(
      Object.fromEntries(
        chainCourses.map((course, index) => [
          course.id.toString(),
          chainPurchases[index] as unknown as ChainPurchase,
        ]),
      ),
    );
  }, [account]);

  const refreshComments = useCallback(async () => {
    if (!selectedId || !contractsConfigured) {
      setComments([]);
      return;
    }
    const result = await publicClient.readContract({
      address: universityAddress,
      abi: universityAbi,
      functionName: "getComments",
      args: [selectedId],
    });
    setComments(result as unknown as ChainComment[]);
  }, [selectedId]);

  useEffect(() => {
    refresh().catch((error) => setNotice(errorMessage(error)));
  }, [refresh]);

  useEffect(() => {
    refreshComments().catch((error) => setNotice(errorMessage(error)));
  }, [refreshComments]);

  useEffect(() => {
    fetchSubgraphStatus()
      .then(setSubgraphStatus)
      .catch(() => setSubgraphStatus(null));
  }, []);

  async function transact(
    label: string,
    action: (
      client: Awaited<ReturnType<typeof walletClientFor>>,
    ) => Promise<Hash>,
  ) {
    if (!wallet) {
      login();
      return;
    }
    setBusy(label);
    setNotice("");
    try {
      const client = await walletClientFor(wallet);
      const hash = await action(client);
      setLastTx(hash);
      await waitForSuccess(hash);
      setNotice(`${label}已确认`);
      await refresh();
      await refreshComments();
    } catch (error) {
      setNotice(errorMessage(error));
      throw error;
    } finally {
      setBusy("");
    }
  }

  async function claimYD() {
    await transact("领取测试 YD", (client) =>
      client.writeContract({
        address: faucetAddress,
        abi: faucetAbi,
        functionName: "claim",
      }),
    ).catch(() => undefined);
  }

  async function buyCourse(course: ChainCourse) {
    if (!wallet || !account) {
      login();
      return;
    }
    setBusy("购买课程");
    setNotice("");
    try {
      const client = await walletClientFor(wallet);
      const allowance = await publicClient.readContract({
        address: ydTokenAddress,
        abi: ydTokenAbi,
        functionName: "allowance",
        args: [account, universityAddress],
      });
      if (allowance < course.price) {
        setBusy("授权 YD");
        const approveHash = await client.writeContract({
          address: ydTokenAddress,
          abi: ydTokenAbi,
          functionName: "approve",
          args: [universityAddress, course.price],
        });
        setLastTx(approveHash);
        await waitForSuccess(approveHash);
      }

      setBusy("支付并购买");
      const buyHash = await client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "buyCourse",
        args: [course.id],
      });
      setLastTx(buyHash);
      await waitForSuccess(buyHash);
      setNotice("购买成功，课程已经写入你的链上学习记录");
      await refresh();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy("");
    }
  }

  async function saveUsername() {
    if (!wallet || !account || !usernameInput.trim()) return;
    setBusy("签名用户名");
    setNotice("");
    try {
      const message = [
        "Web3 University profile update",
        `Wallet: ${account}`,
        `Username: ${usernameInput.trim()}`,
        "Network: Sepolia (11155111)",
      ].join("\n");
      const { signature } = await signMessage(
        { message },
        { address: account },
      );
      const valid = await verifyMessage({
        address: account,
        message,
        signature: signature as `0x${string}`,
      });
      if (!valid) throw new Error("用户名签名校验失败");

      await transact("更新链上用户名", (client) =>
        client.writeContract({
          address: universityAddress,
          abi: universityAbi,
          functionName: "setUsername",
          args: [usernameInput.trim()],
        }),
      );
    } catch (error) {
      setNotice(errorMessage(error));
      setBusy("");
    }
  }

  async function publishComment() {
    if (!selectedId || !commentInput.trim()) return;
    await transact("发布链上评论", (client) =>
      client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "addComment",
        args: [selectedId, commentInput.trim()],
      }),
    )
      .then(() => setCommentInput(""))
      .catch(() => undefined);
  }

  async function requestCompletion() {
    if (!selectedId || completionOracleAddress === zeroAddress) return;
    const label =
      completionOracleMode === "chainlink"
        ? "提交 Chainlink 完课核验"
        : "提交演示完课核验";
    await transact(label, (client) =>
      client.writeContract({
        address: completionOracleAddress,
        abi: completionOracleAbi,
        functionName: "requestMyCompletion",
        args: [selectedId],
      }),
    ).catch(() => undefined);
  }

  async function adminComplete() {
    if (!selectedId || !account) return;
    await transact("管理员确认完课", (client) =>
      client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "confirmCompletion",
        args: [account, selectedId],
      }),
    ).catch(() => undefined);
  }

  async function requestPublisher() {
    await transact("提交讲师申请", (client) =>
      client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "requestPublisher",
      }),
    ).catch(() => undefined);
  }

  async function submitCourse() {
    await transact("提交课程上架申请", (client) =>
      client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "requestCourse",
        args: [
          courseForm.title,
          courseForm.description,
          courseForm.videoURI,
          courseForm.certificateImageURI,
          parseEther(courseForm.price || "4"),
        ],
      }),
    ).catch(() => undefined);
  }

  async function approvePublisher() {
    if (!adminPublisher) return;
    await transact("批准讲师", (client) =>
      client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "approvePublisher",
        args: [getAddress(adminPublisher)],
      }),
    ).catch(() => undefined);
  }

  async function activateCourse() {
    if (!adminCourseId) return;
    await transact("批准课程上架", (client) =>
      client.writeContract({
        address: universityAddress,
        abi: universityAbi,
        functionName: "setCourseStatus",
        args: [BigInt(adminCourseId), 1],
      }),
    ).catch(() => undefined);
  }

  const activeCourses = courses.filter(
    (course) => course.status === 1 || isAdmin || isPublisher,
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top">
          <span className="brand-mark">W3</span>
          <span>
            <strong>Web3 大学</strong>
            <small>ONCHAIN UNIVERSITY</small>
          </span>
        </a>
        <nav>
          <a href="#courses">课程</a>
          <a href="#learn">学习</a>
          <a href="#profile">个人中心</a>
          <a href="#studio">创作者</a>
        </nav>
        {authenticated && account ? (
          <button className="wallet-chip" onClick={logout}>
            <span className="online-dot" />
            {username || shortAddress(account)}
          </button>
        ) : (
          <button className="button button--solid" onClick={login} disabled={!ready}>
            Privy 登录
          </button>
        )}
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">SEPOLIA · LEARN / OWN / PROVE</span>
            <h1>
              学习不止留下进度，
              <span>还留下链上证明。</span>
            </h1>
            <p>
              课程、YD 支付、评论和结业证书由智能合约驱动。登录即创建 Privy
              钱包，用一次次签名组成你的公开学习履历。
            </p>
            <div className="hero-actions">
              <a className="button button--accent" href="#courses">
                浏览链上课程
              </a>
              {!authenticated ? (
                <button className="button button--ghost" onClick={login}>
                  创建学习钱包
                </button>
              ) : null}
            </div>
          </div>
          <div className="hero-orbit" aria-hidden="true">
            <div className="orbit orbit--one" />
            <div className="orbit orbit--two" />
            <div className="chain-core">
              <strong>YD</strong>
              <span>LEARN TOKEN</span>
            </div>
          </div>
          <div className="hero-stats">
            <div><strong>{courses.length.toString().padStart(2, "0")}</strong><span>链上课程</span></div>
            <div><strong>4 YD</strong><span>演示课价格</span></div>
            <div><strong>ERC-721</strong><span>结业证书</span></div>
          </div>
        </section>

        {!contractsConfigured ? (
          <aside className="notice notice--warning">
            合约地址尚未配置，当前为视觉预览。部署 Sepolia 后会自动启用链上读写。
          </aside>
        ) : null}
        {notice ? (
          <aside className="notice">
            <span>{notice}</span>
            {lastTx ? <a href={explorerTx(lastTx)} target="_blank" rel="noreferrer">查看交易 ↗</a> : null}
          </aside>
        ) : null}

        <section className="section" id="courses">
          <div className="section-heading">
            <div>
              <span className="eyebrow">COURSE MARKET</span>
              <h2>课程由老师提交，由合约确认归属</h2>
            </div>
            <span className="section-note">{busy || `${activeCourses.length} 门课程`}</span>
          </div>
          <div className="course-grid">
            {activeCourses.map((course, index) => {
              const purchase = purchases[course.id.toString()] || emptyPurchase;
              return (
                <article
                  className={`course-card ${selectedId === course.id ? "course-card--selected" : ""}`}
                  key={course.id.toString()}
                  onClick={() => setSelectedId(course.id)}
                >
                  <div className={`course-visual course-visual--${(index % 3) + 1}`}>
                    <span>0{course.id.toString()}</span>
                    <strong>{course.title.slice(0, 2)}</strong>
                    <small>ONCHAIN COURSE</small>
                  </div>
                  <div className="course-body">
                    <div className="course-meta">
                      <span className={`status status--${course.status}`}>{statusLabel[course.status]}</span>
                      <span>{formatEther(course.price)} YD</span>
                    </div>
                    <h3>{course.title}</h3>
                    <p>{course.description}</p>
                    <div className="course-footer">
                      <span>{shortAddress(course.publisher)}</span>
                      <strong>{purchase.purchasedAt > 0n ? (purchase.completed ? "已结业" : "已购买") : "查看课程 →"}</strong>
                    </div>
                  </div>
                </article>
              );
            })}
            {activeCourses.length === 0 ? (
              <div className="empty-state">链上暂时没有课程。管理员完成首批上架后会显示在这里。</div>
            ) : null}
          </div>
        </section>

        <section className="section learning-section" id="learn">
          <div className="section-heading">
            <div>
              <span className="eyebrow">LEARNING ROOM</span>
              <h2>{selectedCourse?.title || "选择一门课程"}</h2>
            </div>
            {selectedCourse ? <span className="price-pill">{formatEther(selectedCourse.price)} YD</span> : null}
          </div>
          {selectedCourse ? (
            <div className="learning-grid">
              <div className="video-panel">
                {selectedPurchase.purchasedAt > 0n ? (
                  <video controls preload="metadata" src={assetUrl(selectedCourse.videoURI)}>
                    你的浏览器不支持视频播放。
                  </video>
                ) : (
                  <div className="video-lock">
                    <span>LOCKED LESSON</span>
                    <strong>购买后解锁课程视频</strong>
                    <p>钱包会依次请求 YD 授权与课程购买两笔交易。</p>
                  </div>
                )}
                <div className="lesson-actions">
                  {selectedPurchase.purchasedAt === 0n ? (
                    <button className="button button--accent" onClick={() => buyCourse(selectedCourse)} disabled={Boolean(busy) || selectedCourse.status !== 1}>
                      {busy || `Approve + 购买 ${formatEther(selectedCourse.price)} YD`}
                    </button>
                  ) : selectedPurchase.completed ? (
                    <a className="button button--accent" href={`${explorerAddress(certificateAddress)}#readContract`} target="_blank" rel="noreferrer">
                      查看证书 #{selectedPurchase.certificateTokenId.toString()}
                    </a>
                  ) : (
                    <>
                      {completionOracleAddress !== zeroAddress ? (
                        <button className="button button--accent" onClick={requestCompletion} disabled={Boolean(busy)}>
                          {completionOracleMode === "chainlink"
                            ? "Chainlink 核验完课"
                            : "演示预言机核验完课"}
                        </button>
                      ) : null}
                      {isAdmin ? (
                        <button className="button button--ghost" onClick={adminComplete} disabled={Boolean(busy)}>
                          管理员演示完课
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
              <aside className="discussion-panel">
                <div className="panel-title">
                  <h3>链上讨论</h3><span>{comments.length}</span>
                </div>
                <div className="comments">
                  {comments.map((comment) => (
                    <div className="comment" key={comment.id.toString()}>
                      <div><strong>{shortAddress(comment.author)}</strong><time>{new Date(Number(comment.createdAt) * 1000).toLocaleDateString("zh-CN")}</time></div>
                      <p>{comment.content}</p>
                    </div>
                  ))}
                  {comments.length === 0 ? <p className="muted">购买者的第一条评论会永久出现在这里。</p> : null}
                </div>
                {selectedPurchase.purchasedAt > 0n ? (
                  <div className="comment-form">
                    <textarea maxLength={280} value={commentInput} onChange={(event) => setCommentInput(event.target.value)} placeholder="写下你的链上评论（最多 280 字节）" />
                    <button className="button button--solid" onClick={publishComment} disabled={!commentInput.trim() || Boolean(busy)}>发布评论</button>
                  </div>
                ) : null}
              </aside>
            </div>
          ) : <div className="empty-state">从上方课程市场选择一门课。</div>}
        </section>

        <section className="section profile-section" id="profile">
          <div className="profile-card">
            <span className="eyebrow">PRIVY PROFILE</span>
            <h2>个人中心</h2>
            {authenticated && account ? (
              <>
                <div className="wallet-address"><span>嵌入式钱包</span><code>{account}</code></div>
                <div className="balance-row"><strong>{Number(formatEther(balance)).toLocaleString()} YD</strong><span>测试网学习余额</span></div>
                <button className="button button--accent" onClick={claimYD} disabled={hasClaimed || Boolean(busy)}>
                  {hasClaimed ? "已领取 20 YD" : "领取 20 YD 测试币"}
                </button>
              </>
            ) : <button className="button button--accent" onClick={login}>登录并创建钱包</button>}
          </div>
          <div className="signature-card">
            <span className="eyebrow">SIGN TO UPDATE</span>
            <h3>修改链上用户名</h3>
            <p>先用 Privy 钱包签署资料变更声明，再发送链上交易。签名会在浏览器本地验证。</p>
            <input value={usernameInput} maxLength={64} onChange={(event) => setUsernameInput(event.target.value)} placeholder="输入用户名" disabled={!authenticated} />
            <button className="button button--solid" onClick={saveUsername} disabled={!authenticated || !usernameInput.trim() || Boolean(busy)}>签名并更新</button>
            {user?.id ? <small>Privy User · {user.id.slice(0, 18)}…</small> : null}
          </div>
        </section>

        <section className="section studio-section" id="studio">
          <div className="section-heading">
            <div><span className="eyebrow">PUBLISHER STUDIO</span><h2>商家与老师上架工作台</h2></div>
          </div>
          {!authenticated ? <div className="empty-state">登录后可以申请成为课程发布者。</div> : (
            <div className="studio-grid">
              <div className="studio-card">
                <h3>发布者身份</h3>
                <p>{isPublisher ? "当前钱包已有发布权限。" : publisherPending ? "申请已上链，等待 owner 审批。" : "提交申请后，由合约 owner 批准。"}</p>
                {!isPublisher && !publisherPending ? <button className="button button--solid" onClick={requestPublisher} disabled={Boolean(busy)}>申请成为老师</button> : null}
              </div>
              {isPublisher ? (
                <div className="studio-card studio-card--wide">
                  <h3>提交课程需求</h3>
                  <div className="form-grid">
                    <input placeholder="课程名称" value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} />
                    <input placeholder="价格（YD）" value={courseForm.price} onChange={(e) => setCourseForm({ ...courseForm, price: e.target.value })} />
                    <textarea placeholder="课程简介" value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} />
                    <input placeholder="视频 URI" value={courseForm.videoURI} onChange={(e) => setCourseForm({ ...courseForm, videoURI: e.target.value })} />
                    <input placeholder="证书图片 URI" value={courseForm.certificateImageURI} onChange={(e) => setCourseForm({ ...courseForm, certificateImageURI: e.target.value })} />
                  </div>
                  <button className="button button--accent" onClick={submitCourse} disabled={!courseForm.title || !courseForm.videoURI || Boolean(busy)}>提交上架审核</button>
                </div>
              ) : null}
              {isAdmin ? (
                <div className="studio-card studio-card--admin">
                  <h3>Owner 审批</h3>
                  <div className="inline-form"><input placeholder="申请人钱包地址" value={adminPublisher} onChange={(e) => setAdminPublisher(e.target.value)} /><button className="button button--solid" onClick={approvePublisher}>批准讲师</button></div>
                  <div className="inline-form"><input placeholder="待审课程 ID" value={adminCourseId} onChange={(e) => setAdminCourseId(e.target.value)} /><button className="button button--solid" onClick={activateCourse}>批准课程</button></div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </main>

      <footer>
        <div className="brand"><span className="brand-mark">W3</span><span><strong>Web3 大学</strong><small>HARDHAT · PRIVY · CHAINLINK · THE GRAPH</small></span></div>
        <p>仅部署于测试网，不代表真实资产、投资产品或正式学历。</p>
        {subgraphStatus ? (
          <span className="graph-status">
            THE GRAPH · {subgraphStatus.courseCount} COURSES · BLOCK #{subgraphStatus.indexedBlock}
          </span>
        ) : null}
        {universityAddress !== zeroAddress ? <a href={explorerAddress(universityAddress)} target="_blank" rel="noreferrer">Sepolia 合约 ↗</a> : null}
      </footer>
    </div>
  );
}

export default App;
