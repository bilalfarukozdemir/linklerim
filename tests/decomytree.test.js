/** Decomytree bağlantısı ve geçici alan adı yönlendirmesi. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeLink } from "../lib/links.js";

const links = JSON.parse(await readFile(new URL("../public/links.json", import.meta.url), "utf8"));
const vercel = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));

test("decomytree sezon dışında sayfada gizli, kaydı ve /go/ yönlendirmesi durur", () => {
	const tree = links.links.find((link) => link.slug === "decomytree");
	assert.ok(tree);
	assert.match(tree.slug, /^[a-z0-9-]+$/);
	assert.equal(tree.title, "Ağacını süsle, arkadaşların mesaj bıraksın");
	assert.equal(tree.desc, "3D yılbaşı ağacı · mesajlar 25 Aralık'ta açılır");
	assert.equal(tree.url, "https://decomytree.vitrincim.com");
	assert.equal(tree.emoji, "🎄");
	assert.equal(tree.en.title, "Decorate my tree with friends");
	assert.equal(tree.en.desc, "3D Christmas tree · messages open on Dec 25");
	assert.equal("icon" in tree, false);
	assert.equal("featured" in tree, false);
	assert.equal(tree.hidden, true);
	assert.equal(normalizeLink(tree).url, tree.url);
});

test("Kingdom ilk sırada; telefon mağazaya, diğerleri tanıtım sayfasına gider", () => {
	const kingdom = links.links[0];
	assert.equal(kingdom.slug, "kingdom");
	const link = normalizeLink(kingdom);
	assert.match(link.ios, /id6832350327$/);
	assert.match(link.android, /com\.ironcoreapps\.towerdefence$/);
	assert.equal(link.url, "https://vitrincim.com/isler/kingdom-deliverance");
});

test("decomytree yolları geçici olarak proje alan adına yönlenir", () => {
	assert.deepEqual(vercel.redirects, [
		{ source: "/decomytree", destination: "https://decomytree.vitrincim.com", permanent: false },
		{ source: "/decomytree/:path*", destination: "https://decomytree.vitrincim.com/:path*", permanent: false },
	]);
	assert.ok(Array.isArray(vercel.rewrites));
	assert.ok(Array.isArray(vercel.headers));
});
