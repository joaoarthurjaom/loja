// Publicação gratuita no GitHub Pages pela API do GitHub (direto do navegador).
(function () {
  const API = "https://api.github.com";

  class GitHub {
    constructor(token, dono, repo) { this.token = token; this.dono = dono; this.repo = repo; this.branch = "main"; }

    async req(metodo, caminho, corpo, aceitar) {
      const r = await fetch(API + caminho, {
        method: metodo,
        headers: {
          Authorization: "Bearer " + this.token,
          Accept: aceitar || "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(corpo ? { "Content-Type": "application/json" } : {})
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
        cache: "no-store"
      });
      if (!r.ok) {
        let msg = r.status + "";
        try { const j = await r.json(); msg += " " + (j.message || ""); if (j.errors) msg += " " + JSON.stringify(j.errors); } catch (e) { /* sem corpo */ }
        const err = new Error(msg); err.status = r.status; throw err;
      }
      if (r.status === 204) return null;
      return aceitar && aceitar.includes("raw") ? r.text() : r.json();
    }

    async usuario() { return this.req("GET", "/user"); }
    rp() { return `/repos/${this.dono}/${this.repo}`; }

    async garantirRepo(log) {
      try {
        const r = await this.req("GET", this.rp());
        this.branch = r.default_branch || "main";
        return false;
      } catch (e) {
        if (e.status !== 404) throw e;
      }
      log && log("Criando o repositório " + this.repo + "…");
      const r = await this.req("POST", "/user/repos", { name: this.repo, description: "Minha loja online", auto_init: true, has_issues: false, has_wiki: false, has_projects: false });
      this.branch = r.default_branch || "main";
      for (let i = 0; i < 10; i++) {          // o primeiro commit leva alguns segundos
        try { await this.req("GET", `${this.rp()}/git/ref/heads/${this.branch}`); return true; } catch (e) { await new Promise((ok) => setTimeout(ok, 1500)); }
      }
      return true;
    }

    async lerArquivo(caminho) {
      try { return await this.req("GET", `${this.rp()}/contents/${caminho}?ref=${this.branch}`, null, "application/vnd.github.raw+json"); }
      catch (e) { if (e.status === 404) return null; throw e; }
    }

    // arquivos: { caminho: {texto} | {base64} }, apagarPrefixo: remove arquivos dessa pasta que não estão em manter
    async commit(arquivos, mensagem, { apagarPrefixo, manter } = {}, log) {
      const ref = await this.req("GET", `${this.rp()}/git/ref/heads/${this.branch}`);
      const ultimo = await this.req("GET", `${this.rp()}/git/commits/${ref.object.sha}`);
      const arvore = [];
      const nomes = Object.keys(arquivos);
      let n = 0;
      for (const caminho of nomes) {
        const a = arquivos[caminho];
        const blob = await this.req("POST", `${this.rp()}/git/blobs`, a.base64 !== undefined ? { content: a.base64, encoding: "base64" } : { content: a.texto, encoding: "utf-8" });
        arvore.push({ path: caminho, mode: "100644", type: "blob", sha: blob.sha });
        log && log(`Enviando arquivos… ${++n}/${nomes.length}`);
      }
      if (apagarPrefixo) {
        const atual = await this.req("GET", `${this.rp()}/git/trees/${ultimo.tree.sha}?recursive=1`);
        (atual.tree || []).forEach((t) => {
          if (t.type === "blob" && t.path.startsWith(apagarPrefixo) && !arquivos[t.path] && !(manter || new Set()).has(t.path)) {
            arvore.push({ path: t.path, mode: "100644", type: "blob", sha: null });
          }
        });
      }
      const nova = await this.req("POST", `${this.rp()}/git/trees`, { base_tree: ultimo.tree.sha, tree: arvore });
      if (nova.sha === ultimo.tree.sha) return { semMudancas: true };
      const c = await this.req("POST", `${this.rp()}/git/commits`, { message: mensagem, tree: nova.sha, parents: [ultimo.sha] });
      await this.req("PATCH", `${this.rp()}/git/refs/heads/${this.branch}`, { sha: c.sha });
      return { sha: c.sha };
    }

    async criarBlob(base64) {
      const b = await this.req("POST", `${this.rp()}/git/blobs`, { content: base64, encoding: "base64" });
      return b.sha;
    }

    // entradas: [{ path, sha }] já enviadas com criarBlob; textos: { caminho: conteúdo }
    async commitArvore(entradas, textos, mensagem) {
      const ref = await this.req("GET", `${this.rp()}/git/ref/heads/${this.branch}`);
      const ultimo = await this.req("GET", `${this.rp()}/git/commits/${ref.object.sha}`);
      const arvore = entradas.map((e) => ({ path: e.path, mode: "100644", type: "blob", sha: e.sha }));
      Object.entries(textos || {}).forEach(([path, content]) => arvore.push({ path, mode: "100644", type: "blob", content }));
      const nova = await this.req("POST", `${this.rp()}/git/trees`, { base_tree: ultimo.tree.sha, tree: arvore });
      const c = await this.req("POST", `${this.rp()}/git/commits`, { message: mensagem, tree: nova.sha, parents: [ultimo.sha] });
      await this.req("PATCH", `${this.rp()}/git/refs/heads/${this.branch}`, { sha: c.sha });
    }

    async ativarPages() {
      try {
        await this.req("POST", `${this.rp()}/pages`, { source: { branch: this.branch, path: "/" } });
      } catch (e) {
        if (e.status !== 409) throw e;    // 409 = já está ativo
      }
    }

    async statusPages() {
      try { return await this.req("GET", `${this.rp()}/pages`); } catch (e) { return null; }
    }

    // Domínio próprio (ex.: makeupmais.com.br). O arquivo CNAME também é publicado junto com o site.
    async definirDominio(dominio) {
      await this.req("PUT", `${this.rp()}/pages`, { cname: dominio || null });
    }
    async forcarHttps() {
      try { await this.req("PUT", `${this.rp()}/pages`, { https_enforced: true }); return true; } catch (e) { return false; }
    }

    urlSite() {
      if (this.dominio) return `https://${this.dominio}/`;
      const host = `${this.dono.toLowerCase()}.github.io`;
      return this.repo.toLowerCase() === host ? `https://${host}/` : `https://${host}/${this.repo}/`;
    }
    urlBruta() { return `https://raw.githubusercontent.com/${this.dono}/${this.repo}/${this.branch}/`; }
  }

  window.GitHub = GitHub;
})();
