/** Decomytree bağlantısı ve geçici alan adı yönlendirmesi. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const links = JSON.parse(await readFile(new URL("../public/links.json", import.meta.url), "utf8"));
const vercel = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));

test("decomytree bağlantısı doğru içerik ve sırayla listelenir", () => {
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
	assert.equal("hidden" in tree, false);
	assert.equal(links.links[links.links.indexOf(tree) + 1].slug, "veyra-aksiyon");
});

test("decomytree yolları geçici olarak proje alan adına yönlenir", () => {
	assert.deepEqual(vercel.redirects, [
		{ source: "/decomytree", destination: "https://decomytree.vitrincim.com", permanent: false },
		{ source: "/decomytree/:path*", destination: "https://decomytree.vitrincim.com/:path*", permanent: false },
	]);
	assert.ok(Array.isArray(vercel.rewrites));
	assert.ok(Array.isArray(vercel.headers));
});
