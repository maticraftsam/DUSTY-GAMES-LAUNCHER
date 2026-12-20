const fs = require("node:fs");
const path = require("node:path");
const https = require("node:https");
const crypto = require("node:crypto");
const AdmZip = require("adm-zip");

const MANIFEST_URL = "https://raw.githubusercontent.com/maticraftsam/DUSTY-GAMES-LAUNCHER/main/modpack.json";

function get(url, destination, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error("Demasiadas redirecciones."));
    https.get(url, response => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume();
        return get(new URL(response.headers.location, url).toString(), destination, redirects + 1).then(resolve, reject);
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error("No se pudo descargar el modpack (HTTP " + response.statusCode + ")."));
      }
      const out = fs.createWriteStream(destination);
      response.pipe(out);
      out.on("finish", () => out.close(resolve));
      out.on("error", reject);
    }).on("error", reject);
  });
}

async function installMods(onStatus) {
  const manifestResponse = await fetch(MANIFEST_URL);
  if (!manifestResponse.ok) throw new Error("No se pudo consultar la versión del modpack.");
  const manifest = await manifestResponse.json();
  if (manifest.minecraft !== "1.20.1" || manifest.loader !== "Forge") throw new Error("El manifiesto no corresponde a Forge 1.20.1.");
  const gameDir = path.join(require("electron").app.getPath("userData"), "DustyGames");
  const modsDir = path.join(gameDir, "mods");
  fs.mkdirSync(modsDir, { recursive: true });
  const archive = path.join(gameDir, "modpack-download.zip");
  onStatus("Obteniendo enlace de MediaFire…");
  let downloadUrl = manifest.archiveUrl;
  if (manifest.archivePageUrl) {
    const pageResponse = await fetch(manifest.archivePageUrl);
    if (!pageResponse.ok) throw new Error("No se pudo abrir la página de MediaFire.");
    const html = await pageResponse.text();
    const match = html.match(/<a[^>]+id=["']downloadButton["'][^>]+href=["']([^"']+)["']/i)
      || html.match(/<a[^>]+href=["']([^"']+)["'][^>]+id=["']downloadButton["']/i);
    if (!match) throw new Error("MediaFire no proporcionó un enlace directo. Inténtalo de nuevo más tarde.");
    downloadUrl = match[1].replace(/&amp;/g, "&");
  }
  onStatus("Descargando modpack " + manifest.version + "…");
  await get(downloadUrl, archive);
  const digest = crypto.createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
  if (digest !== manifest.archiveSha256) {
    fs.rmSync(archive, { force: true });
    throw new Error("La verificación SHA-256 no coincide. Descarga cancelada.");
  }
  onStatus("Verificando e instalando mods…");
  const zip = new AdmZip(archive);
  const entries = zip.getEntries().filter(e => !e.isDirectory && e.entryName.toLowerCase().endsWith(".jar"));
  if (!entries.length) throw new Error("El archivo no contiene mods .jar.");
  for (const entry of entries) {
    const filename = path.basename(entry.entryName);
    if (!filename || filename === "." || filename === "..") continue;
    fs.writeFileSync(path.join(modsDir, filename), entry.getData());
  }
  fs.rmSync(archive, { force: true });
  onStatus(entries.length + " mods instalados. Falta configurar el inicio de Minecraft.");
  return { count: entries.length, version: manifest.version, modsDir };
}

module.exports = { installMods };