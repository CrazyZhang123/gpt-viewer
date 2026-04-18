import React from "react";
import { Link } from "react-router-dom";
import AppIcon from "@/components/AppIcon";

const tabLabels = ["精选", "生活方式", "工作效率"];
const appCatalog = [
  {
    title: "Adobe Photoshop",
    subtitle: "Edit & transform your images",
    badge: "Ps",
    tone: "blue"
  },
  {
    title: "Airtable",
    subtitle: "Add structured data to ChatGPT",
    badge: "A",
    tone: "black"
  },
  {
    title: "Apple Music",
    subtitle: "Build playlists and find music",
    badge: "♪",
    tone: "pink"
  },
  {
    title: "Booking.com",
    subtitle: "Find hotels, homes and more",
    badge: "B",
    tone: "navy"
  }
];

export default function AppsRoute() {
  return (
    <div className="route-body apps-route">
      <div className="apps-topline">
        <div className="apps-heading">
          <h1 className="route-page-title">
            应用 <span className="route-pill">测试版</span>
          </h1>
          <p className="route-subtitle">在 ChatGPT 中与你喜爱的应用对话</p>
        </div>
        <label className="apps-search-shell">
          <AppIcon name="search" className="apps-search-icon" />
          <input type="text" placeholder="搜索应用" readOnly />
        </label>
      </div>

      <section className="apps-hero-banner">
        <div className="apps-hero-copy">
          <div className="app-logo-chip">Ps</div>
          <div className="apps-hero-prompt">@Adobe Photoshop add lens blur</div>
          <h2>使用 Photoshop 进行编辑</h2>
          <p>编辑并美化图片</p>
          <button type="button" className="apps-hero-cta">
            查看
          </button>
        </div>
        <div className="apps-hero-media">
          <div className="apps-hero-frame">
            <img src="/official/apps/masthead-photoshop-1.jpg" alt="Photoshop 应用展示" loading="lazy" />
          </div>
        </div>
      </section>

      <div className="apps-tab-row">
        {tabLabels.map((tab, index) => (
          <button key={tab} type="button" className={`apps-tab${index === 0 ? " active" : ""}`}>
            {tab}
          </button>
        ))}
      </div>

      <div className="apps-list">
        {appCatalog.map((app) => {
          return (
            <article key={app.title} className="apps-list-item">
              <div className={`apps-list-icon tone-${app.tone}`}>{app.badge}</div>
              <div className="apps-list-copy">
                <div className="apps-list-title">{app.title}</div>
                <div className="apps-list-subtitle">{app.subtitle}</div>
              </div>
              <AppIcon name="arrow-right" className="apps-list-arrow" />
            </article>
          );
        })}
      </div>
    </div>
  );
}
