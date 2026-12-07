/** /go/<slug> yönlendirme + tık sayacı testleri. */

import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { handleGo, recordClick } from "../lib/go.js";

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const BASE = "https://link.ornek.com";

const LINKS = {
	profile: { name: "Test Kullanıcı", bio: "bio", accent: "#4f7cff" },
	links: [
		{ slug: "github", title: "GitHub", url: "https://github.com/test", emoji: "💻", featured: true },
		{ slug: "mail", title: "E-posta", url: "mailto:test@ornek.com" },
		{ slug: "kotu", title: "Kötü link", url: "javascript:alert(1)" },
		{ slug: "kapali", title: "Kapalı", url: "https://ornek.com", active: false },
		{ slug: "bio-tumblr", title: "Bio: Tumblr", url: "https://link.ornek.com/", hidden: true },
	],
};

/** links.json'u ağa çıkmadan servis et. */
const gercekFetch = globalThis.fetch;
beforeEach(() => {
	globalThis.fetch = async (input) => {
		const url = typeof input === "string" ? input : input.url;
		if (url.endsWith("/links.json")) {
			return new Response(JSON.stringify(LINKS), {
				headers: { "content-type": "application/json" },
			});
		}
		throw new Error(`beklenmeyen istek: ${url}`);
	};
});
afterEach(() => {
	globalThis.fetch = gercekFetch;
});

/** D1 taklidi: çalıştırılan batch'leri kaydeder. */
function fakeDb({ shouldThrow = false } = {}) {
	const batches = [];
	return {
		batches,
		prepare(sql) {
			return {
				sql: sql.replace(/\s+/g, " ").trim(),
				params: [],
				bind(...params) {
					this.params = params;
					return this;
				},
			};
		},
		async batch(statements) {
			if (shouldThrow) throw new Error("D1 down");
			batches.push(statements.map((s) => ({ sql: s.sql, params: s.params })));
			return statements.map(() => ({ success: true }));
		},
	};
}

function request(slug, { method = "GET", headers = { "user-agent": IPHONE } } = {}) {
	return new Request(`${BASE}/go/${slug}`, { method, headers });
}

const go = (slug, opts = {}) =>
	handleGo({ request: opts.request ?? request(slug), db: opts.db, slug, baseUrl: BASE, ...opts.extra });

test("gerçek tık: 302 + hedef URL + D1'e tek kayıt", async () => {
	const db = fakeDb();
	const response = await go("github", { db });

	assert.equal(response.status, 302);
	assert.equal(response.headers.get("location"), "https://github.com/test");
	assert.equal(response.headers.get("cache-control"), "no-store");
	assert.equal(db.batches.length, 1);

	const [toplam, gunluk] = db.batches[0];
	assert.match(toplam.sql, /INSERT INTO clicks /);
	assert.equal(toplam.params[0], "github");
	assert.match(toplam.params[1], /^\d{4}-\d{2}-\d{2}T/);
	assert.equal(toplam.params[1], toplam.params[2]);
	assert.match(gunluk.sql, /INSERT INTO clicks_daily/);
	assert.deepEqual(gunluk.params, ["github", toplam.params[1].slice(0, 10)]);

	// Gizlilik: IP / user-agent / referrer hiçbir parametreye sızmamalı
	const tumParametreler = JSON.stringify(db.batches);
	assert.equal(tumParametreler.includes("iPhone"), false);
	assert.equal(tumParametreler.includes("Mozilla"), false);
});

test("bot tıkı sayılmaz ama yönlendirme yine çalışır", async () => {
	const db = fakeDb();
	const response = await go("github", {
		db,
		request: request("github", { headers: { "user-agent": "WhatsApp/2.23.20.0 A" } }),
	});
	assert.equal(response.status, 302);
	assert.equal(response.headers.get("location"), "https://github.com/test");
	assert.equal(db.batches.length, 0);
});

test("HEAD ve prefetch sayılmaz", async () => {
	const db = fakeDb();
	await go("github", { db, request: request("github", { method: "HEAD" }) });
	await go("github", {
		db,
		request: request("github", { headers: { "user-agent": IPHONE, purpose: "prefetch" } }),
	});
	assert.equal(db.batches.length, 0);
});

test("slug büyük/küçük harf ve sondaki slash toleranslı", async () => {
	const db = fakeDb();
	const response = await handleGo({ request: request("GitHub"), db, slug: "GitHub/", baseUrl: BASE });
	assert.equal(response.status, 302);
	assert.equal(db.batches[0][0].params[0], "github");
});

test("mailto linki de yönlendirilir", async () => {
	const response = await go("mail", { db: fakeDb() });
	assert.equal(response.status, 302);
	assert.equal(response.headers.get("location"), "mailto:test@ornek.com");
});

test("bilinmeyen slug ve güvensiz şema 404 döner, sayaç artmaz", async () => {
	const db = fakeDb();
	assert.equal((await go("yok", { db })).status, 404);
	assert.equal((await go("kotu", { db })).status, 404); // javascript: elenir
	assert.equal(db.batches.length, 0);
});

test("D1 hatası yönlendirmeyi bozmaz", async () => {
	const db = fakeDb({ shouldThrow: true });
	const orijinal = console.error;
	console.error = () => {};
	try {
		const response = await go("github", { db });
		assert.equal(response.status, 302);
		assert.equal(response.headers.get("location"), "https://github.com/test");
	} finally {
		console.error = orijinal;
	}
});

test("D1 ayarlanmamışsa site yine çalışır", async () => {
	const response = await go("github", { db: null });
	assert.equal(response.status, 302);
});

test("links.json okunamazsa 404 döner, çökmez", async () => {
	globalThis.fetch = async () => new Response("bulunamadi", { status: 404 });
	const response = await go("github", { db: fakeDb() });
	assert.equal(response.status, 404);
});

test("recordClick UTC gün kovasını doğru hesaplar", async () => {
	const db = fakeDb();
	await recordClick(db, "blog", new Date("2026-08-13T22:45:09.123Z"));
	const [toplam, gunluk] = db.batches[0];
	assert.deepEqual(toplam.params, ["blog", "2026-08-13T22:45:09.123Z", "2026-08-13T22:45:09.123Z"]);
	assert.deepEqual(gunluk.params, ["blog", "2026-08-13"]);
});

test("waitUntil verilirse kayıt arka plana atılır", async () => {
	const db = fakeDb();
	const bekleyenler = [];
	const response = await handleGo({
		request: request("github"),
		db,
		slug: "github",
		baseUrl: BASE,
		waitUntil: (promise) => bekleyenler.push(promise),
	});
	assert.equal(response.status, 302);
	assert.equal(bekleyenler.length, 1);
	await Promise.all(bekleyenler);
	assert.equal(db.batches.length, 1);
});

test("active:false olan link 404 verir", async () => {
	const db = fakeDb();
	const response = await handleGo({ request: request("kapali"), db, slug: "kapali", baseUrl: BASE });
	assert.equal(response.status, 404);
});

test("sahibin tıkı sayılmaz ama yönlendirme yine çalışır", async () => {
	const db = fakeDb();
	const res = await go("github", {
		db,
		request: request("github", { headers: { "user-agent": IPHONE, cookie: "linklerim_sahip=1" } }),
	});
	assert.equal(res.status, 302);
	assert.equal(db.batches.length, 0);
});

test("hidden link sayfada görünmese de yönlendirir ve sayılır", async () => {
	const db = fakeDb();
	const response = await handleGo({
		request: new Request(`${BASE}/go/bio-tumblr`, { headers: { "user-agent": IPHONE } }),
		db,
		slug: "bio-tumblr",
		baseUrl: BASE,
	});
	assert.equal(response.status, 302);
	assert.equal(response.headers.get("location"), "https://link.ornek.com/");
	assert.equal(db.batches.length, 1);
});

test("mağaza hedefi: Apple cihazı ios'a, Android android'e, diğerleri url'e gider", async () => {
	const { pickTarget } = await import("../lib/go.js");
	const { normalizeLink } = await import("../lib/links.js");
	const link = normalizeLink({
		slug: "raf-oyun",
		title: "Oyun",
		url: "https://ornek.com/oyun",
		ios: "https://apps.apple.com/app/id1",
		android: "https://play.google.com/store/apps/details?id=a.b",
	});
	const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36";
	const IPAD_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15";
	const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36";
	assert.equal(pickTarget(link, IPHONE), link.ios);
	assert.equal(pickTarget(link, IPAD_MAC), link.ios);
	assert.equal(pickTarget(link, ANDROID), link.android);
	assert.equal(pickTarget(link, WINDOWS), link.url);
	assert.equal(pickTarget(link, null), link.url);
	// Yalnız android alanı varsa iPhone url'e düşer.
	const yalnizPlay = normalizeLink({ slug: "x", title: "X", url: "https://ornek.com", android: link.android });
	assert.equal(pickTarget(yalnizPlay, IPHONE), "https://ornek.com");
	assert.equal(pickTarget(yalnizPlay, ANDROID), link.android);
	// Güvensiz mağaza adresi düşer.
	const kotu = normalizeLink({ slug: "y", title: "Y", url: "https://ornek.com", ios: "javascript:alert(1)" });
	assert.equal(kotu.ios, undefined);
	assert.equal(pickTarget(kotu, IPHONE), "https://ornek.com");
});

test("handleGo: iPhone isteği ios hedefine 302 döner", async () => {
	const onceki = globalThis.fetch;
	globalThis.fetch = async () =>
		new Response(
			JSON.stringify({
				links: [{ slug: "raf", title: "Raf", url: "https://ornek.com", ios: "https://apps.apple.com/app/id1" }],
			}),
			{ headers: { "content-type": "application/json" } },
		);
	try {
		const request = new Request(`${BASE}/go/raf`, { headers: { "user-agent": IPHONE } });
		const response = await handleGo({ request, db: null, slug: "raf", baseUrl: BASE });
		assert.equal(response.status, 302);
		assert.equal(response.headers.get("location"), "https://apps.apple.com/app/id1");
	} finally {
		globalThis.fetch = onceki;
	}
});
