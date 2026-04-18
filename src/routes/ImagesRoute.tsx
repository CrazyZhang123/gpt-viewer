import React from "react";
import { Link } from "react-router-dom";
import AppIcon from "@/components/AppIcon";

const styleCards = [
  { label: "漫画风潮", image: "/official/images/doodle_v2.webp" },
  { label: "繁花之躯", image: "/official/images/flower-petals.webp" },
  { label: "鎏金塑像", image: "/official/images/gold.webp" },
  { label: "蜡笔画风", image: "/official/images/crayon_2.webp" },
  { label: "时尚追踪", image: "/official/images/paparazzi.webp" }
];

const discoverSeeds = [
  { title: "塑造我的帝王风范", image: "/official/images/me-as-an-emperor.webp" },
  { title: "创作卡通画", image: "/official/images/create-a-cartoon.webp" },
  { title: "将我的宠物拟人化", image: "/official/images/reimagine-my-pet-as-a-human.webp" },
  { title: "我成为 K-Pop 明星会是什么样的？", image: "/official/images/style-me.webp" },
  { title: "打造锅盖头造型", image: "/official/images/give-them-a-bowl-cut.webp" },
  { title: "重新装饰我的房间", image: "/official/images/redecorate-my-room.webp" }
];

export default function ImagesRoute() {
  return (
    <div className="route-body images-route">
      <div className="route-header-block">
        <h1 className="route-page-title">图片</h1>
      </div>

      <div className="prompt-composer image-composer">
        <div className="prompt-composer-main image-composer-main">
          <span className="prompt-leading-icon" aria-hidden="true">
            <AppIcon name="image" />
          </span>
          <div className="prompt-composer-placeholder">描述新图片</div>
          <button type="button" className="prompt-icon-button" aria-label="语音输入">
            <AppIcon name="mic" />
          </button>
          <button type="button" className="prompt-send-button prompt-send-button-muted" aria-label="上传并继续">
            <AppIcon name="arrow-up" />
          </button>
        </div>
      </div>

      <section className="content-section">
        <div className="section-title-row">
          <div className="section-title-copy">
            <h2>在图像上试用风格效果</h2>
          </div>
          <div className="carousel-controls" aria-hidden="true">
            <button type="button" className="carousel-button">
              <AppIcon name="arrow-right" className="carousel-arrow carousel-arrow-left" />
            </button>
            <button type="button" className="carousel-button">
              <AppIcon name="arrow-right" className="carousel-arrow" />
            </button>
          </div>
        </div>
        <div className="style-gallery">
          {styleCards.map((card) => (
            <article key={card.label} className="style-card">
              <img src={card.image} alt={card.label} loading="lazy" />
              <span>{card.label}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="content-section">
        <div className="section-title-row">
          <div className="section-title-copy">
            <h2>发现新事物</h2>
          </div>
          <div className="carousel-controls" aria-hidden="true">
            <button type="button" className="carousel-button">
              <AppIcon name="arrow-right" className="carousel-arrow carousel-arrow-left" />
            </button>
            <button type="button" className="carousel-button">
              <AppIcon name="arrow-right" className="carousel-arrow" />
            </button>
          </div>
        </div>
        <div className="discover-grid">
          {discoverSeeds.map((seed) => {
            return (
              <article key={seed.title} className="discover-card">
                <img className="discover-card-image" src={seed.image} alt={seed.title} loading="lazy" />
                <div className="discover-card-copy">
                  <div className="discover-card-title">{seed.title}</div>
                  <div className="discover-card-meta">
                    探索灵感模板
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
