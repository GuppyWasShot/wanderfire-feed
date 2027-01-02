"use strict";
// Shows the Mail every player gets as news. The section stays hidden while
// there is none, or when the feed cannot be read.
{
const NAMES = { coins: ["Coins", "coin"], gold: ["Gold", "gold"], exp: ["EXP", "exp"], fabric: ["Fabric", "fabric"], shards: ["Soul Shards", "shard"], metal: ["Forge Hammers", "metal"], hourglass: ["Hourglass", "hourglass"], starlight: ["Starlight", "starlight"] };
const utc = (text) => Date.parse(text.length === 10 ? `${text}T00:00:00Z` : text.replace(/Z?$/, "Z"));
const make = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };

function entry(mail) {
  const item = make("li");
  item.className = "panel";
  const date = make("time", new Date(utc(mail.sent)).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" }));
  date.dateTime = mail.sent;
  item.append(make("h3", mail.title), date, make("p", mail.body));
  const gifts = (mail.rewards ?? []).filter((reward) => Object.hasOwn(NAMES, reward?.currency_id));
  if (gifts.length) {
    const row = make("div");
    row.className = "gifts";
    for (const { currency_id, amount } of gifts) {
      const [name, icon] = NAMES[currency_id];
      const gift = make("span");
      const image = new Image(38, 38);
      image.src = `img/icons/${icon}.png`;
      image.alt = "";
      gift.append(image, `${Number(amount).toLocaleString("en")} ${name}`);
      row.append(gift);
    }
    item.append(row);
  }
  return item;
}

fetch("mail/v1.json", { cache: "no-cache" }).then((response) => response.json()).then((feed) => {
  const now = Date.now();
  const live = feed.mails.filter((mail) => ["title", "body", "sent"].every((key) => typeof mail?.[key] === "string")
    && utc(mail.sent) <= now && !(typeof mail.expires === "string" && utc(mail.expires) <= now));
  live.sort((a, b) => utc(b.sent) - utc(a.sent));
  if (!live.length) return;
  document.getElementById("news-list").replaceChildren(...live.slice(0, 5).map(entry));
  document.getElementById("news").hidden = false;
}).catch(() => {});
}
