import { ChangeEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ArchiveProvider, useArchiveContext } from "@/store/archiveStore";
import { ProjectProvider, useProjectContext } from "@/store/projectStore";
import AppIcon from "@/components/AppIcon";
import HomeRoute from "@/routes/HomeRoute";
import ConversationRoute from "@/routes/ConversationRoute";
import ImagesRoute from "@/routes/ImagesRoute";
import AppsRoute from "@/routes/AppsRoute";
import DeepResearchRoute from "@/routes/DeepResearchRoute";
import CodexRoute from "@/routes/CodexRoute";
import ProjectRoute from "@/routes/ProjectRoute";

const routeNavItems = [
  { label: "新聊天", to: "/", icon: "compose" as const, end: true },
  { label: "图片", to: "/images", icon: "image" as const },
  { label: "应用", to: "/apps", icon: "apps" as const },
  { label: "深度研究", to: "/deep-research", icon: "research" as const },
  { label: "Codex", to: "/codex", icon: "codex" as const }
];

const SIDEBAR_COLLAPSE_KEY = "viewer.sidebarCollapsed";

function getInitial(value?: string) {
  const normalized = value?.trim();
  if (!normalized) {
    return "G";
  }
  return normalized.slice(0, 1).toUpperCase();
}

function formatDateTime(value?: string) {
  if (!value) {
    return "未记录";
  }
  const numeric = Number(value);
  const date = Number.isFinite(numeric) && numeric > 0 ? new Date(numeric * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function InnerApp() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { archives, activeAlias, setActiveAlias, ready, saving, importArchive, activeArchive } = useArchiveContext();
  const { projects, createProject } = useProjectContext();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  const [modelOpen, setModelOpen] = useState(false);
  const [activeModel, setActiveModel] = useState("ChatGPT Plus");
  const modelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (modelRef.current && !modelRef.current.contains(event.target as Node)) {
        setModelOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSidebarOpen(false);
    setSearchOpen(false);
    setSearch("");
  }, [pathname]);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const query = window.matchMedia("(min-width: 960px)");
    const handleMediaChange = (event: MediaQueryList | MediaQueryListEvent) => {
      const matches = "matches" in event ? event.matches : query.matches;
      setIsDesktop(matches);
      if (!matches) {
        setSidebarCollapsed(false);
        return;
      }
      setSidebarCollapsed(window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true");
    };
    handleMediaChange(query);
    if (query.addEventListener) {
      query.addEventListener("change", handleMediaChange);
      return () => query.removeEventListener("change", handleMediaChange);
    }
    query.addListener(handleMediaChange);
    return () => query.removeListener(handleMediaChange);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !isDesktop) {
      return;
    }
    window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, sidebarCollapsed ? "true" : "false");
  }, [isDesktop, sidebarCollapsed]);

  const conversations = useMemo(() => activeArchive?.conversations ?? [], [activeArchive]);
  const filteredConversations = useMemo(() => {
    if (!search.trim()) {
      return conversations;
    }
    const normalized = search.trim().toLowerCase();
    return conversations.filter((item) => item.title.toLowerCase().includes(normalized));
  }, [conversations, search]);

  const currentConversation = useMemo(() => {
    const currentId = pathname.startsWith("/c/") ? pathname.slice(3) : undefined;
    return conversations.find((item) => item.id === currentId);
  }, [conversations, pathname]);

  const handleImport = () => {
    setSearchOpen(false);
    setSearch("");
    fileInputRef.current?.click();
  };

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) {
      return;
    }
    try {
      for (const file of files) {
        await importArchive(file);
      }
    } finally {
      event.target.value = "";
    }
  };

  const handleOpenSearch = () => {
    if (isDesktop && sidebarCollapsed) {
      setSidebarCollapsed(false);
      setSearchOpen(true);
      return;
    }
    setSearchOpen((prev) => {
      const next = !prev;
      if (!next) {
        setSearch("");
      }
      return next;
    });
  };

  const toggleSidebar = () => {
    if (isDesktop) {
      setSidebarCollapsed((prev) => !prev);
      setSearchOpen(false);
      setSearch("");
      return;
    }
    setSidebarOpen((prev) => !prev);
  };

  const handleSidebarControl = () => {
    if (isDesktop) {
      setSidebarCollapsed((prev) => !prev);
      return;
    }
    setSidebarOpen(false);
  };

  const accountInitial = getInitial(activeArchive?.account.name ?? activeArchive?.account.alias ?? activeAlias);
  const accountName = activeArchive?.account.name ?? activeArchive?.account.alias ?? activeAlias ?? "未导入账号";
  const accountCaption = activeArchive?.account.email ?? "个人帐户";
  const showHeaderAction = pathname.startsWith("/c/");
  const showCollapsedSidebar = isDesktop && sidebarCollapsed;
  const shellClassName = [
    "app-shell",
    sidebarOpen ? "sidebar-open" : "",
    showCollapsedSidebar ? "sidebar-collapsed" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={shellClassName}>
      <button
        type="button"
        className={`sidebar-backdrop${sidebarOpen ? " visible" : ""}`}
        aria-label="关闭侧栏"
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`app-sidebar${sidebarOpen ? " open" : ""}${showCollapsedSidebar ? " collapsed" : ""}`}>
        <div className="sidebar-top">
          <Link className="sidebar-brand-link" to="/" aria-label="ChatGPT 首页">
            <span className="brand-mark" aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="sidebar-collapse-button"
            aria-label={isDesktop ? (showCollapsedSidebar ? "展开侧栏" : "收起侧栏") : "关闭侧栏"}
            aria-expanded={isDesktop ? !showCollapsedSidebar : sidebarOpen}
            onClick={handleSidebarControl}
          >
            <AppIcon name={isDesktop ? "sidebar-panel" : "close"} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="主导航">
          <NavLink
            to={routeNavItems[0].to}
            end={routeNavItems[0].end}
            title={showCollapsedSidebar ? routeNavItems[0].label : undefined}
            className={({ isActive }) => `sidebar-nav-link${isActive ? " active" : ""}`}
          >
            <AppIcon name={routeNavItems[0].icon} className="sidebar-nav-icon" />
            {!showCollapsedSidebar && <span className="sidebar-link-label">{routeNavItems[0].label}</span>}
          </NavLink>
          <button
            type="button"
            className={`sidebar-nav-link sidebar-nav-button${searchOpen || search ? " active" : ""}`}
            onClick={handleOpenSearch}
            aria-expanded={searchOpen}
            title={showCollapsedSidebar ? "搜索聊天" : undefined}
          >
            <AppIcon name="search" className="sidebar-nav-icon" />
            {!showCollapsedSidebar && <span className="sidebar-link-label">搜索聊天</span>}
          </button>
          {routeNavItems.slice(1).map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.end}
              title={showCollapsedSidebar ? item.label : undefined}
              className={({ isActive }) => `sidebar-nav-link${isActive ? " active" : ""}`}
            >
              <AppIcon name={item.icon} className="sidebar-nav-icon" />
              {!showCollapsedSidebar && <span className="sidebar-link-label">{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        {!showCollapsedSidebar && (
          <section className="sidebar-group sidebar-project-group">
            <div className="sidebar-section-row">
              <div className="sidebar-heading">项目</div>
            </div>
            <div className="sidebar-mini-list">
              <button
                type="button"
                className="sidebar-mini-item sidebar-new-project-item"
                onClick={() => { setCreatingProject(true); setNewProjectName(""); }}
              >
                <AppIcon name="project" className="sidebar-project-icon" />
                <span className="sidebar-link-label">新项目</span>
              </button>
              {creatingProject && (
                <div className="sidebar-mini-item sidebar-project-creating">
                  <AppIcon name="project" className="sidebar-project-icon" />
                  <input
                    className="sidebar-project-inline-input"
                    placeholder="输入项目名称…"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                      if (e.key === "Enter" && newProjectName.trim()) {
                        const p = createProject(newProjectName);
                        setCreatingProject(false);
                        setNewProjectName("");
                        navigate(`/project/${p.id}`);
                      } else if (e.key === "Escape") {
                        setCreatingProject(false);
                        setNewProjectName("");
                      }
                    }}
                    onBlur={() => {
                      if (newProjectName.trim()) {
                        const p = createProject(newProjectName);
                        navigate(`/project/${p.id}`);
                      }
                      setCreatingProject(false);
                      setNewProjectName("");
                    }}
                    autoFocus
                  />
                </div>
              )}
              {projects.map((project) => (
                <Link
                  key={project.id}
                  to={`/project/${project.id}`}
                  className={`sidebar-mini-item sidebar-project-item${pathname === `/project/${project.id}` ? " active" : ""}`}
                >
                  <AppIcon name="project" className="sidebar-project-icon" />
                  <span className="sidebar-project-label">{project.name}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {!showCollapsedSidebar && (
          <section className="sidebar-group sidebar-recent-group">
            <div className="sidebar-section-row">
              <div className="sidebar-heading">最近</div>
              <button className="sidebar-action-button" onClick={handleImport} disabled={saving || !ready}>
                {saving ? "导入中…" : "导入对话"}
              </button>
              <input
                ref={(element) => (fileInputRef.current = element)}
                type="file"
                accept=".json"
                multiple
                onChange={handleFiles}
                style={{ display: "none" }}
              />
            </div>
            {searchOpen && (
              <label className="sidebar-inline-search">
                <AppIcon name="search" className="sidebar-search-icon" />
                <input
                  ref={(element) => (searchInputRef.current = element)}
                  className="sidebar-search-input"
                  placeholder="搜索已导入对话"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            )}
            <div className="sidebar-scroll">
              {filteredConversations.length ? (
                filteredConversations.map((conversation) => (
                  <Link
                    key={conversation.id}
                    to={`/c/${conversation.id}`}
                    className={`conversation-item${pathname === `/c/${conversation.id}` ? " active" : ""}`}
                  >
                    <div className="conversation-title">{conversation.title || "未命名对话"}</div>
                  </Link>
                ))
              ) : (
                <div className="sidebar-empty-state">
                  暂无对话
                </div>
              )}
            </div>
          </section>
        )}

        <footer className="sidebar-footer">

          <div className="sidebar-account">
            <div className="sidebar-avatar">{accountInitial}</div>
            {!showCollapsedSidebar && (
              <div className="sidebar-account-copy">
                <strong>{accountName}</strong>
                <span>{accountCaption}</span>
              </div>
            )}
          </div>
        </footer>
      </aside>

      <div className="app-panel">
        <header className="app-header">
          <div className="app-header-left">
            <button
              type="button"
              className="app-menu-button"
              aria-label={sidebarOpen ? "关闭侧栏" : "打开侧栏"}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              <AppIcon name={sidebarOpen ? "close" : "menu"} />
            </button>
            <div className="header-model-selector" ref={modelRef}>
              <button
                type="button"
                className="header-brand-button"
                onClick={() => setModelOpen(prev => !prev)}
              >
                <span className="header-brand-label">{currentConversation ? currentConversation.title : activeModel}</span>
                {!currentConversation && <AppIcon name="chevron-down" className={`header-brand-caret ${modelOpen ? "open" : ""}`} />}
              </button>
              {modelOpen && !currentConversation && (
                <div className="model-selector-dropdown">
                  <button type="button" className="model-selector-item" onClick={() => { setActiveModel("ChatGPT Plus"); setModelOpen(false); }}>
                    <AppIcon name="waveform" className="model-selector-icon" />
                    <div className="model-selector-text">
                      <div className="model-selector-name">ChatGPT Plus</div>
                      <div className="model-selector-desc">我们最智能的高级模型</div>
                    </div>
                    {activeModel === "ChatGPT Plus" && <AppIcon name="check" className="model-selector-check" />}
                  </button>
                  <button type="button" className="model-selector-item" onClick={() => { setActiveModel("ChatGPT 4o"); setModelOpen(false); }}>
                    <AppIcon name="codex" className="model-selector-icon" />
                    <div className="model-selector-text">
                      <div className="model-selector-name">ChatGPT 4o</div>
                      <div className="model-selector-desc">适合日常任务，非常快速</div>
                    </div>
                    {activeModel === "ChatGPT 4o" && <AppIcon name="check" className="model-selector-check" />}
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="app-header-actions">
            {showHeaderAction && (
              <button type="button" className="header-icon-button" aria-label="聚焦视图" onClick={toggleSidebar}>
                <AppIcon name="focus" />
              </button>
            )}
          </div>
        </header>

        <main className={`app-body${pathname.startsWith("/c/") ? " conversation-layout" : ""}`}>
          <Routes>
            <Route index element={<HomeRoute />} />
            <Route path="c/:conversationId" element={<ConversationRoute />} />
            <Route path="images" element={<ImagesRoute />} />
            <Route path="apps" element={<AppsRoute />} />
            <Route path="deep-research" element={<DeepResearchRoute />} />
            <Route path="codex" element={<CodexRoute />} />
            <Route path="project/:projectId" element={<ProjectRoute />} />
            <Route path="*" element={<HomeRoute />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ArchiveProvider>
      <ProjectProvider>
        <InnerApp />
      </ProjectProvider>
    </ArchiveProvider>
  );
}
