// Painel de cadastro da loja
(function () {
  const C = window.Comum;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = C.esc;

  // ---------- estado e armazenamento ----------
  let est = { dados: null, pendentes: {}, alterado: false, baseRemota: "", publicadoEm: null };
  const cacheImg = {};          // imagens já publicadas, mantidas para exibir nesta sessão
  let aba = "produtos";
  const filtro = { busca: "", cat: "", status: "" };

  const conexao = {
    get() { try { return JSON.parse(localStorage.getItem("lojaConexao") || "null"); } catch (e) { return null; } },
    set(v) { v ? localStorage.setItem("lojaConexao", JSON.stringify(v)) : localStorage.removeItem("lojaConexao"); }
  };
  const dominioLoja = () => C.dominioValido((est.dados && est.dados.config && est.dados.config.dominio) || "");
  const gh = () => {
    const c = conexao.get();
    if (!c || !c.token) return null;
    const g = new GitHub(c.token, c.dono, c.repo);
    g.dominio = dominioLoja();
    return g;
  };

  function idb() {
    return new Promise((ok, falha) => {
      const r = indexedDB.open("lojaAdmin", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => falha(r.error);
    });
  }
  async function idbGet(k) {
    const db = await idb();
    return new Promise((ok) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); });
  }
  async function idbSet(k, v) {
    const db = await idb();
    return new Promise((ok, falha) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = () => falha(t.error); });
  }
  let tSalvar;
  function salvar(marcar = true) {
    if (marcar) est.alterado = true;
    atualizarStatus();
    clearTimeout(tSalvar);
    tSalvar = setTimeout(() => idbSet("rascunho", est).catch((e) => toast("Não foi possível salvar no navegador: " + e.message, true)), 250);
  }

  const img = (p) => (!p ? "" : est.pendentes[p] || cacheImg[p] || (/^(https?:|data:)/.test(p) ? p : (est.baseRemota || "") + p));
  const bg = (p) => (p ? `background-image:url('${img(p).replace(/'/g, "%27")}')` : "");
  const D = () => est.dados;

  async function iniciar() {
    if (location.search.includes("selftest")) return autoteste();
    // No site publicado, reconhece dono/repositório pelo endereço
    const m = /^([^.]+)\.github\.io$/i.exec(location.hostname);
    if (m && !conexao.get()) {
      const repo = location.pathname.split("/").filter(Boolean)[0];
      localStorage.setItem("lojaDetectado", JSON.stringify({ dono: m[1], repo: repo && !repo.endsWith(".html") ? repo : m[1] + ".github.io" }));
    }
    const r = await idbGet("rascunho").catch(() => null);
    if (r && r.dados) est = Object.assign(est, r);
    const g = gh();
    if (g) {
      est.baseRemota = g.urlBruta();
      if (!est.dados || !est.alterado) {
        try {
          const txt = await g.lerArquivo("dados/loja.json");
          if (txt) { est.dados = JSON.parse(txt); est.alterado = false; }
        } catch (e) { toast("Não consegui ler a loja publicada: " + e.message, true); }
      }
    }
    if (!est.dados) { est.dados = JSON.parse(JSON.stringify(window.LOJA_EXEMPLO)); est.alterado = true; }
    est.dados = C.normalizarDados(est.dados);
    // Dados trazidos da RediRedi (dados/importado.js): entram sozinhos se só houver os produtos de exemplo
    const imp = window.LOJA_IMPORTADA;
    let perguntarImportacao = false;
    const soExemplo = est.dados.produtos.every((p) => /^p\d+$/.test(p.id));
    if (imp && soExemplo) {
      // Também recupera quando o Chrome apagou o rascunho (ex.: disco cheio) depois de já ter importado
      const jaImportado = localStorage.getItem("lojaImportado") === imp.importadoDe;
      aplicarImportacao(); aba = "produtos";
      if (jaImportado) toast("Os dados salvos no navegador tinham sido apagados. Recarreguei seus produtos da RediRedi.", true);
    } else if (imp && localStorage.getItem("lojaImportado") !== imp.importadoDe) perguntarImportacao = true;
    // Pede ao Chrome para não apagar os dados do painel quando faltar espaço
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    // Chave Pix definida depois da importação: preenche se o painel ainda estiver sem chave
    const ci = imp && imp.config, cd = est.dados.config;
    if (ci && ci.chavePix && !cd.chavePix) {
      ["chavePix", "tipoChavePix", "pixNome", "pixCidade"].forEach((k) => { if (ci[k] && !cd[k]) cd[k] = ci[k]; });
      cd.tipoChavePix = ci.tipoChavePix;
      if (!(cd.pagamentos || []).some((p) => /pix/i.test(p))) cd.pagamentos = ["Pix"].concat(cd.pagamentos || []);
      est.alterado = true;
    }
    if (ci && ci.dominio && !cd.dominio) { cd.dominio = ci.dominio; est.alterado = true; }
    salvar(false);
    if (!g && !imp && !localStorage.getItem("lojaVisitado")) { localStorage.setItem("lojaVisitado", "1"); aba = "config"; toast("Bem-vinda! Comece pelas configurações da loja."); }
    ir(aba);
    if (perguntarImportacao && await confirmar(`Encontrei os dados da sua loja na RediRedi (${imp.produtos.length} produtos). Substituir os dados atuais do painel por eles?`, "Importar")) {
      aplicarImportacao(); ir("produtos");
    } else if (perguntarImportacao) localStorage.setItem("lojaImportado", imp.importadoDe);
  }

  function aplicarImportacao() {
    const imp = window.LOJA_IMPORTADA;
    est.dados = C.normalizarDados(JSON.parse(JSON.stringify(imp)));
    est.alterado = true;
    localStorage.setItem("lojaImportado", imp.importadoDe);
    localStorage.setItem("lojaVisitado", "1");
    salvar();
    toast(`${imp.produtos.length} produtos e ${imp.categorias.length} categorias importados da RediRedi`);
  }

  function atualizarStatus() {
    const s = $("#statusAlteracao");
    const g = gh();
    if (est.alterado) { s.className = "status pend"; s.textContent = g ? "● Alterações não publicadas" : "● Salvo neste computador (ainda não publicado)"; }
    else { s.className = "status ok"; s.textContent = "✓ Tudo publicado"; }
    $("#menuNome").textContent = (D() && D().config.nome) || "Painel da loja";
    const vl = $("#btnVerLoja");
    if (g) { vl.hidden = false; vl.href = g.urlSite(); } else vl.hidden = true;
    $("#btnPublicar").textContent = g ? "Publicar alterações" : "Colocar no ar";
  }

  function ir(nova) {
    aba = nova;
    $$(".menu nav button").forEach((b) => b.classList.toggle("ativo", b.dataset.aba === aba));
    ({ produtos: telaProdutos, categorias: telaCategorias, cupons: telaCupons, config: telaConfig, importar: telaImportar, publicar: telaPublicar })[aba]();
    window.scrollTo(0, 0);
  }

  // ---------- utilidades de UI ----------
  let tt;
  function toast(msg, erro) { const t = $("#toast"); t.textContent = msg; t.className = "toast" + (erro ? " erro" : ""); t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), erro ? 6000 : 2600); }
  function modal(html, classe = "") { $("#modalCaixa").className = "modal-caixa " + classe; $("#modalCaixa").innerHTML = html; $("#modal").hidden = false; document.body.style.overflow = "hidden"; }
  function fecharModal() { $("#modal").hidden = true; document.body.style.overflow = ""; }
  function confirmar(texto, botao = "Excluir") {
    return new Promise((ok) => {
      modal(`<h3>${esc(texto)}</h3><div class="modal-rodape"><button class="btn sec" id="nao">Cancelar</button><button class="btn perigo" id="sim">${esc(botao)}</button></div>`, "peq");
      $("#sim").onclick = () => { fecharModal(); ok(true); };
      $("#nao").onclick = () => { fecharModal(); ok(false); };
    });
  }
  const chave = (attrs, marcado) => `<label class="chave"><input type="checkbox" ${attrs} ${marcado ? "checked" : ""}><span></span></label>`;
  const nomeCat = (id) => (D().categorias.find((c) => c.id === id) || {}).nome || "";
  const fmtNum = (v) => (C.num(v) === null ? "" : String(C.num(v)).replace(".", ","));
  const gramas = (kg) => (C.num(kg) === null ? "" : String(Math.round(C.num(kg) * 1000)));

  // Testa o serviço de frete (Cloudflare Worker) com um CEP e um item de 50 reais do tamanho padrão
  async function testarFrete() {
    const c = D().config, res = $("#resFrete");
    const cep = C.digitos($("#cepTeste").value);
    const url = String(c.envioUrl || "").trim();
    res.style.color = "";
    if (!/^https:\/\/\S+$/.test(url)) { res.textContent = "Cole antes o endereço do serviço (começa com https://)."; return; }
    if (cep.length !== 8) { res.textContent = "Digite um CEP com 8 números."; return; }
    res.textContent = "Calculando…";
    try {
      const itens = [{ p: { id: "teste" }, pid: "teste", preco: 50, qtd: 1 }];
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cep, produtos: C.produtosFrete(itens, c) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "o serviço respondeu " + r.status);
      if (!(j.opcoes || []).length) { res.textContent = "O serviço funcionou, mas nenhuma transportadora atende esse CEP."; return; }
      res.style.color = "var(--green)";
      res.innerHTML = "✓ Funcionando! Um item de R$ 50 do tamanho padrão:<br>" + j.opcoes.map((o) => `${esc(C.nomeFrete(o))}: <b>${C.dinheiro(o.preco)}</b>${o.prazo ? ` · até ${C.prazoFrete(o.prazo, c)} dias úteis` : ""}`).join("<br>");
    } catch (e) {
      res.style.color = "var(--red)";
      res.textContent = "Não funcionou: " + (e.message === "Failed to fetch" ? "não consegui acessar o endereço (confira se está certo e se o Worker foi publicado com Deploy)" : e.message);
    }
  }
  const fmtDin = (v) => (C.num(v) === null ? "" : C.num(v).toFixed(2).replace(".", ","));

  function escolherArquivo(accept, multiplo) {
    return new Promise((ok) => {
      const inp = $("#arquivo");
      inp.value = ""; inp.accept = accept; inp.multiple = !!multiplo;
      inp.onchange = () => ok([...inp.files]);
      inp.click();
    });
  }

  // Reduz e converte a imagem (WebP quando o navegador suporta)
  function processarImagem(arquivo, max = 1200) {
    return new Promise((ok, falha) => {
      const leitor = new FileReader();
      leitor.onerror = () => falha(new Error("não foi possível ler o arquivo"));
      leitor.onload = () => {
        const im = new Image();
        im.onerror = () => falha(new Error("formato de imagem não suportado"));
        im.onload = () => {
          const k = Math.min(1, max / Math.max(im.width, im.height));
          const cv = document.createElement("canvas");
          cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
          const cx = cv.getContext("2d");
          cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height);
          cx.drawImage(im, 0, 0, cv.width, cv.height);
          let url = cv.toDataURL("image/webp", 0.82), ext = "webp";
          if (!url.startsWith("data:image/webp")) { url = cv.toDataURL("image/jpeg", 0.85); ext = "jpg"; }
          ok({ url, ext });
        };
        im.src = leitor.result;
      };
      leitor.readAsDataURL(arquivo);
    });
  }
  async function novaImagem(arquivo, prefixo, max) {
    const { url, ext } = await processarImagem(arquivo, max);
    const caminho = `img/${prefixo}-${C.id()}.${ext}`;
    est.pendentes[caminho] = url;
    return caminho;
  }

  // ---------- PRODUTOS ----------
  function telaProdutos() {
    const d = D();
    const total = d.produtos.length;
    const ativos = d.produtos.filter((p) => p.ativo !== false).length;
    const esg = d.produtos.filter((p) => p.ativo !== false && C.esgotado(p)).length;
    const promo = d.produtos.filter((p) => C.emPromo(p)).length;
    $("#tela").innerHTML = `
      <div class="cab"><div><h2>Produtos</h2><span class="muted">Cadastre, edite e organize o que aparece na loja.</span></div>
        <button class="btn" id="novoProduto">+ Novo produto</button></div>
      <div class="cards-resumo">
        <div class="painel"><span class="muted small">Cadastrados</span><b>${total}</b></div>
        <div class="painel"><span class="muted small">Visíveis na loja</span><b>${ativos}</b></div>
        <div class="painel"><span class="muted small">Esgotados</span><b>${esg}</b></div>
        <div class="painel"><span class="muted small">Em promoção</span><b>${promo}</b></div>
      </div>
      <div class="filtros">
        <input type="search" id="fBusca" placeholder="Buscar por nome, código ou marca…" value="${esc(filtro.busca)}">
        <select id="fCat"><option value="">Todas as categorias</option><option value="-" ${filtro.cat === "-" ? "selected" : ""}>Sem categoria</option>${d.categorias.map((c) => `<option value="${esc(c.id)}" ${filtro.cat === c.id ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}</select>
        <select id="fStatus">${[["", "Todos"], ["ativo", "Visíveis"], ["oculto", "Ocultos"], ["destaque", "Destaques"], ["promo", "Em promoção"], ["esgotado", "Esgotados"], ["semfoto", "Sem foto"]].map(([v, t]) => `<option value="${v}" ${filtro.status === v ? "selected" : ""}>${t}</option>`).join("")}</select>
      </div>
      <div id="listaProdutos"></div>`;
    $("#novoProduto").onclick = () => editarProduto(null);
    $("#fBusca").oninput = (e) => { filtro.busca = e.target.value; listaProdutos(); };
    $("#fCat").onchange = (e) => { filtro.cat = e.target.value; listaProdutos(); };
    $("#fStatus").onchange = (e) => { filtro.status = e.target.value; listaProdutos(); };
    listaProdutos();
  }

  function listaProdutos() {
    const d = D();
    const termo = C.normalizar(filtro.busca);
    const lista = d.produtos.filter((p) => {
      if (termo && !C.normalizar([p.nome, p.codigo, p.marca].join(" ")).includes(termo)) return false;
      if (filtro.cat === "-" && p.categoriaId && nomeCat(p.categoriaId)) return false;
      if (filtro.cat && filtro.cat !== "-" && p.categoriaId !== filtro.cat) return false;
      switch (filtro.status) {
        case "ativo": return p.ativo !== false;
        case "oculto": return p.ativo === false;
        case "destaque": return !!p.destaque;
        case "promo": return C.emPromo(p);
        case "esgotado": return C.esgotado(p);
        case "semfoto": return !p.imagens.length;
      }
      return true;
    });
    if (!lista.length) { $("#listaProdutos").innerHTML = `<div class="painel vazio">${d.produtos.length ? "Nenhum produto com esses filtros." : "Nenhum produto ainda. Clique em <b>+ Novo produto</b>."}</div>`; return; }
    $("#listaProdutos").innerHTML = `<div class="tabela"><table>
      <thead><tr><th></th><th>Produto</th><th>Categoria</th><th class="r">Preço</th><th class="r">Estoque</th><th>Visível</th><th>Destaque</th><th class="r">Ordem / ações</th></tr></thead>
      <tbody>${lista.map((p) => {
        const [min, max] = C.faixaPreco(p);
        const e = C.estoqueDe(p);
        const vs = C.variacoesAtivas(p);
        return `<tr data-id="${esc(p.id)}">
          <td><div class="thumb">${p.imagens[0] ? `<img loading="lazy" alt="" src="${esc(img(p.imagens[0]))}">` : esc((p.nome || "?").charAt(0).toUpperCase())}</div></td>
          <td><div class="nome-prod" data-acao="editar">${esc(p.nome || "(sem nome)")}</div><span class="muted small">${esc([p.codigo, p.marca, vs.length ? vs.length + " " + (p.variacaoNome || "opções").toLowerCase() : ""].filter(Boolean).join(" · "))}</span></td>
          <td>${esc(nomeCat(p.categoriaId)) || '<span class="muted">—</span>'}</td>
          <td class="r">${min !== max ? C.dinheiro(min) + " – " + C.dinheiro(max) : C.dinheiro(min)}${C.emPromo(p) ? ' <span class="tag rosa">promo</span>' : ""}</td>
          <td class="r">${e === null ? '<span class="muted">—</span>' : e <= 0 ? '<span class="tag vermelho">esgotado</span>' : e}</td>
          <td>${chave('data-acao="ativo"', p.ativo !== false)}</td>
          <td>${chave('data-acao="destaque"', !!p.destaque)}</td>
          <td><div class="acoes-linha">
            <button class="icone" data-acao="subir" title="Subir">↑</button><button class="icone" data-acao="descer" title="Descer">↓</button>
            <button class="icone" data-acao="editar">Editar</button><button class="icone" data-acao="duplicar">Duplicar</button><button class="icone" data-acao="excluir">Excluir</button></div></td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="muted small">A ordem desta lista é a ordem em que os produtos aparecem na loja.</p>`;
  }

  async function acaoProduto(acao, id, el) {
    const d = D();
    const i = d.produtos.findIndex((p) => p.id === id);
    const p = d.produtos[i];
    if (!p) return;
    if (acao === "editar") return editarProduto(id);
    if (acao === "ativo") { p.ativo = el.checked; salvar(); return; }
    if (acao === "destaque") { p.destaque = el.checked; salvar(); return; }
    if (acao === "subir" || acao === "descer") {
      const j = acao === "subir" ? i - 1 : i + 1;
      if (j < 0 || j >= d.produtos.length) return;
      [d.produtos[i], d.produtos[j]] = [d.produtos[j], d.produtos[i]];
      salvar(); listaProdutos(); return;
    }
    if (acao === "duplicar") {
      const novo = JSON.parse(JSON.stringify(p));
      novo.id = C.id("p"); novo.nome = p.nome + " (cópia)"; novo.codigo = "";
      d.produtos.splice(i + 1, 0, novo);
      salvar(); listaProdutos(); toast("Produto duplicado"); return;
    }
    if (acao === "excluir") {
      if (!(await confirmar(`Excluir "${p.nome}"?`))) return;
      d.produtos.splice(i, 1);
      salvar(); telaProdutos(); toast("Produto excluído");
    }
  }

  function editarProduto(id) {
    const d = D();
    const orig = id ? d.produtos.find((p) => p.id === id) : null;
    const p = orig ? JSON.parse(JSON.stringify(orig)) : { id: C.id("p"), nome: "", codigo: "", marca: "", descricao: "", preco: null, precoPromo: null, categoriaId: filtro.cat && filtro.cat !== "-" ? filtro.cat : "", imagens: [], ativo: true, destaque: false, estoque: null, variacaoNome: "", variacoes: [] };

    const desenhar = () => {
      modal(`
        <h3>${orig ? "Editar produto" : "Novo produto"}</h3>
        <div class="form-grade">
          <div class="campo"><label>Fotos</label>
            <div class="fotos" id="fotos">${p.imagens.map((im, k) => `<div class="foto-item"><div class="img" style="${bg(im)}"></div>
              <div class="ctrl"><button data-f="esq" data-k="${k}" title="Mover">←</button><button data-f="del" data-k="${k}" title="Remover">✕</button><button data-f="dir" data-k="${k}" title="Mover">→</button></div></div>`).join("")}
              <button class="foto-add" id="addFoto">+ Adicionar<br>fotos</button></div>
            <small>A primeira foto é a capa. As fotos são reduzidas automaticamente.</small></div>
          <div class="campo c8"><label>Nome do produto *</label><input id="pNome" value="${esc(p.nome)}" maxlength="120"></div>
          <div class="campo c4"><label>Código / SKU</label><input id="pCodigo" value="${esc(p.codigo)}"></div>
          <div class="campo c6"><label>Categoria</label><select id="pCat"><option value="">Sem categoria</option>${d.categorias.map((c) => `<option value="${esc(c.id)}" ${p.categoriaId === c.id ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}<option value="__nova">+ Nova categoria…</option></select></div>
          <div class="campo c6"><label>Marca</label><input id="pMarca" value="${esc(p.marca)}"></div>
          <div class="campo c4"><label>Preço (R$) *</label><input id="pPreco" inputmode="decimal" value="${fmtDin(p.preco)}" placeholder="0,00"></div>
          <div class="campo c4"><label>Preço promocional (R$)</label><input id="pPromo" inputmode="decimal" value="${fmtDin(p.precoPromo)}" placeholder="opcional"><small>Aparece com o preço antigo riscado.</small></div>
          <div class="campo c4"><label>Estoque</label><input id="pEstoque" inputmode="numeric" value="${fmtNum(p.estoque)}" placeholder="sem controle" ${p.variacoes.length ? "disabled" : ""}><small>${p.variacoes.length ? "Controlado em cada opção abaixo." : "Vazio = sem controle de estoque."}</small></div>
          <div class="campo"><label>Descrição</label><textarea id="pDesc" rows="4">${esc(p.descricao)}</textarea></div>
          ${D().config.envioAtivo ? `<div class="campo c3"><label>Peso (g)</label><input id="pPeso" inputmode="numeric" value="${esc(gramas(p.peso))}" placeholder="${esc(gramas(D().config.envioPesoPadrao))}"></div>
          <div class="campo c3"><label>Altura (cm)</label><input id="pAltura" inputmode="decimal" value="${fmtNum(p.altura)}" placeholder="${fmtNum(D().config.envioAltura)}"></div>
          <div class="campo c3"><label>Largura (cm)</label><input id="pLargura" inputmode="decimal" value="${fmtNum(p.largura)}" placeholder="${fmtNum(D().config.envioLargura)}"></div>
          <div class="campo c3"><label>Comprimento (cm)</label><input id="pComp" inputmode="decimal" value="${fmtNum(p.comprimento)}" placeholder="${fmtNum(D().config.envioComprimento)}"></div>
          <div class="campo c12" style="margin-top:-8px"><small class="muted">Para o frete. Vazio = usa o padrão da loja (em cinza).</small></div>` : ""}
          <div class="campo c6"><div class="linha-chave">${chave('id="pAtivo"', p.ativo !== false)} <span>Visível na loja</span></div></div>
          <div class="campo c6"><div class="linha-chave">${chave('id="pDestaque"', !!p.destaque)} <span>Mostrar em Destaques</span></div></div>
          <div class="sep">Variações <span class="muted small" style="font-weight:400">(cores, tons, tamanhos… cada uma pode ter preço e estoque próprios)</span></div>
          <div class="campo c4"><label>Nome da variação</label><input id="pVarNome" value="${esc(p.variacaoNome)}" placeholder="Ex.: Cor, Tom, Tamanho" list="sugVar"><datalist id="sugVar"><option>Cor</option><option>Tom</option><option>Tamanho</option><option>Fragrância</option><option>Volume</option></datalist></div>
          <div class="campo c8"><label>Adicionar várias de uma vez</label><div style="display:flex;gap:8px"><input id="pVarLote" placeholder="Separe por vírgula: Vermelho, Nude, Vinho"><button class="btn sec" id="addLote">Adicionar</button></div></div>
          <div class="campo">${p.variacoes.length ? `<table class="var-tabela"><thead><tr><th>Opção</th><th style="width:130px">Preço próprio</th><th style="width:110px">Estoque</th><th style="width:70px">Ativa</th><th style="width:40px"></th></tr></thead><tbody>
            ${p.variacoes.map((v, k) => `<tr><td><input data-v="nome" data-k="${k}" value="${esc(v.nome)}"></td><td><input data-v="preco" data-k="${k}" inputmode="decimal" value="${fmtDin(v.preco)}" placeholder="igual"></td><td><input data-v="estoque" data-k="${k}" inputmode="numeric" value="${fmtNum(v.estoque)}" placeholder="—"></td><td>${chave(`data-v="ativa" data-k="${k}"`, v.ativa !== false)}</td><td><button class="icone" data-vdel="${k}">✕</button></td></tr>`).join("")}
            </tbody></table>` : '<span class="muted small">Nenhuma variação. Deixe vazio se o produto é único.</span>'}
            <div><button class="btn sec peq" id="addVar" style="margin-top:8px">+ Adicionar opção</button></div></div>
        </div>
        <div class="modal-rodape">${orig ? '<button class="btn perigo" id="pExcluir" style="margin-right:auto">Excluir</button>' : ""}<button class="btn sec" id="pCancelar">Cancelar</button><button class="btn" id="pSalvar">Salvar produto</button></div>`);
      ligar();
    };

    const lerForm = () => {
      p.nome = $("#pNome").value.trim();
      p.codigo = $("#pCodigo").value.trim();
      p.marca = $("#pMarca").value.trim();
      p.categoriaId = $("#pCat").value === "__nova" ? p.categoriaId : $("#pCat").value;
      p.preco = C.num($("#pPreco").value);
      p.precoPromo = C.num($("#pPromo").value);
      p.estoque = p.variacoes.length ? null : C.num($("#pEstoque").value);
      p.descricao = $("#pDesc").value.trim();
      if ($("#pPeso")) {
        const g = C.num($("#pPeso").value);
        p.peso = g === null ? null : g / 1000;
        p.altura = C.num($("#pAltura").value); p.largura = C.num($("#pLargura").value); p.comprimento = C.num($("#pComp").value);
      }
      p.ativo = $("#pAtivo").checked;
      p.destaque = $("#pDestaque").checked;
      p.variacaoNome = $("#pVarNome").value.trim();
      $$("[data-v]").forEach((el) => {
        const v = p.variacoes[+el.dataset.k];
        if (!v) return;
        if (el.dataset.v === "ativa") v.ativa = el.checked;
        else if (el.dataset.v === "nome") v.nome = el.value.trim();
        else v[el.dataset.v] = C.num(el.value);
      });
    };

    const ligar = () => {
      $("#addFoto").onclick = async () => {
        lerForm();
        const arqs = await escolherArquivo("image/*", true);
        if (!arqs.length) return;
        toast("Processando fotos…");
        for (const a of arqs) {
          try { p.imagens.push(await novaImagem(a, "p")); } catch (e) { toast(a.name + ": " + e.message, true); }
        }
        desenhar();
      };
      $$("[data-f]").forEach((b) => (b.onclick = () => {
        lerForm();
        const k = +b.dataset.k, im = p.imagens;
        if (b.dataset.f === "del") im.splice(k, 1);
        if (b.dataset.f === "esq" && k > 0) [im[k - 1], im[k]] = [im[k], im[k - 1]];
        if (b.dataset.f === "dir" && k < im.length - 1) [im[k + 1], im[k]] = [im[k], im[k + 1]];
        desenhar();
      }));
      $("#pCat").onchange = (e) => {
        if (e.target.value !== "__nova") return;
        const nome = (prompt("Nome da nova categoria:") || "").trim();
        if (nome) { const c = { id: C.id("c"), nome, ativa: true }; d.categorias.push(c); lerForm(); p.categoriaId = c.id; salvar(); desenhar(); }
        else e.target.value = p.categoriaId || "";
      };
      $("#addVar").onclick = () => { lerForm(); if (!p.variacaoNome) p.variacaoNome = "Cor"; p.variacoes.push({ id: C.id("v"), nome: "", preco: null, estoque: null, ativa: true }); desenhar(); const ins = $$('[data-v="nome"]'); ins[ins.length - 1].focus(); };
      $("#addLote").onclick = () => {
        lerForm();
        const nomes = $("#pVarLote").value.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
        if (!nomes.length) return;
        if (!p.variacaoNome) p.variacaoNome = "Cor";
        nomes.forEach((nome) => p.variacoes.push({ id: C.id("v"), nome, preco: null, estoque: null, ativa: true }));
        desenhar();
      };
      $$("[data-vdel]").forEach((b) => (b.onclick = () => { lerForm(); p.variacoes.splice(+b.dataset.vdel, 1); desenhar(); }));
      $("#pCancelar").onclick = fecharModal;
      if ($("#pExcluir")) $("#pExcluir").onclick = async () => { await acaoProduto("excluir", p.id); };
      $("#pSalvar").onclick = () => {
        lerForm();
        if (!p.nome) return toast("Informe o nome do produto", true);
        if (p.preco === null && !p.variacoes.some((v) => C.num(v.preco) !== null)) return toast("Informe o preço", true);
        if (p.precoPromo !== null && p.preco !== null && p.precoPromo >= p.preco) return toast("O preço promocional precisa ser menor que o preço normal", true);
        p.variacoes = p.variacoes.filter((v) => v.nome);
        const codigoRepetido = p.codigo && d.produtos.some((x) => x.id !== p.id && x.codigo && x.codigo.toLowerCase() === p.codigo.toLowerCase());
        if (orig) Object.keys(orig).forEach((k) => delete orig[k]), Object.assign(orig, p);
        else d.produtos.unshift(p);
        salvar(); fecharModal(); telaProdutos(); toast(codigoRepetido ? "Produto salvo. Atenção: outro produto usa o mesmo código " + p.codigo : "Produto salvo");
      };
      $("#pNome").focus();
    };
    desenhar();
  }

  // ---------- CATEGORIAS ----------
  function telaCategorias() {
    const d = D();
    const qtd = (id) => d.produtos.filter((p) => p.categoriaId === id).length;
    $("#tela").innerHTML = `
      <div class="cab"><div><h2>Categorias</h2><span class="muted">Organizam os produtos em abas no topo da loja. Categorias vazias não aparecem.</span></div></div>
      <div class="painel"><div style="display:flex;gap:8px"><input class="inp" id="novaCat" placeholder="Nome da nova categoria"><button class="btn" id="addCat">Adicionar</button></div></div>
      ${d.categorias.length ? `<div class="tabela"><table><thead><tr><th>Nome</th><th class="r">Produtos</th><th>Visível</th><th class="r">Ações</th></tr></thead><tbody>
      ${d.categorias.map((c, i) => `<tr data-i="${i}"><td><input class="inp" data-cn value="${esc(c.nome)}"></td><td class="r">${qtd(c.id)}</td><td>${chave("data-ca", c.ativa !== false)}</td>
        <td><div class="acoes-linha"><button class="icone" data-cacao="subir">↑</button><button class="icone" data-cacao="descer">↓</button><button class="icone" data-cacao="excluir">Excluir</button></div></td></tr>`).join("")}
      </tbody></table></div>` : '<div class="painel vazio">Nenhuma categoria.</div>'}`;
    const add = () => {
      const nome = $("#novaCat").value.trim();
      if (!nome) return;
      d.categorias.push({ id: C.id("c"), nome, ativa: true }); salvar(); telaCategorias(); $("#novaCat").focus();
    };
    $("#addCat").onclick = add;
    $("#novaCat").onkeydown = (e) => e.key === "Enter" && add();
    $$("[data-cn]").forEach((el) => (el.onchange = () => { d.categorias[+el.closest("tr").dataset.i].nome = el.value.trim() || "Sem nome"; salvar(); }));
    $$("[data-ca]").forEach((el) => (el.onchange = () => { d.categorias[+el.closest("tr").dataset.i].ativa = el.checked; salvar(); }));
    $$("[data-cacao]").forEach((b) => (b.onclick = async () => {
      const i = +b.closest("tr").dataset.i, c = d.categorias[i];
      if (b.dataset.cacao === "excluir") {
        const n = qtd(c.id);
        if (!(await confirmar(`Excluir a categoria "${c.nome}"?${n ? ` ${n} produto(s) ficarão sem categoria.` : ""}`))) return;
        d.produtos.forEach((p) => { if (p.categoriaId === c.id) p.categoriaId = ""; });
        d.categorias.splice(i, 1);
      } else {
        const j = b.dataset.cacao === "subir" ? i - 1 : i + 1;
        if (j < 0 || j >= d.categorias.length) return;
        [d.categorias[i], d.categorias[j]] = [d.categorias[j], d.categorias[i]];
      }
      salvar(); telaCategorias();
    }));
  }

  // ---------- CUPONS ----------
  function telaCupons() {
    const d = D();
    $("#tela").innerHTML = `
      <div class="cab"><div><h2>Cupons de desconto</h2><span class="muted">O cliente digita o código na sacola antes de enviar o pedido.</span></div><button class="btn" id="addCupom">+ Novo cupom</button></div>
      ${d.cupons.length ? `<div class="tabela"><table><thead><tr><th>Código</th><th>Tipo</th><th>Valor</th><th>Pedido mínimo (R$)</th><th>Ativo</th><th></th></tr></thead><tbody>
      ${d.cupons.map((c, i) => `<tr data-i="${i}">
        <td><input class="inp" data-cp="codigo" value="${esc(c.codigo)}" style="text-transform:uppercase"></td>
        <td><select class="inp" data-cp="tipo"><option value="%" ${c.tipo === "%" ? "selected" : ""}>% do pedido</option><option value="R$" ${c.tipo !== "%" ? "selected" : ""}>R$ fixo</option></select></td>
        <td><input class="inp" data-cp="valor" inputmode="decimal" value="${fmtNum(c.valor)}"></td>
        <td><input class="inp" data-cp="minimo" inputmode="decimal" value="${fmtNum(c.minimo)}" placeholder="sem mínimo"></td>
        <td>${chave('data-cp="ativo"', c.ativo !== false)}</td>
        <td><button class="icone" data-cpdel>Excluir</button></td></tr>`).join("")}</tbody></table></div>` : '<div class="painel vazio">Nenhum cupom criado.</div>'}`;
    $("#addCupom").onclick = () => { d.cupons.push({ codigo: "CUPOM" + (d.cupons.length + 1), tipo: "%", valor: 10, minimo: null, ativo: true }); salvar(); telaCupons(); };
    $$("[data-cp]").forEach((el) => (el.onchange = () => {
      const c = d.cupons[+el.closest("tr").dataset.i], k = el.dataset.cp;
      if (k === "ativo") c.ativo = el.checked;
      else if (k === "codigo") { c.codigo = el.value.trim().toUpperCase().replace(/\s+/g, ""); el.value = c.codigo; }
      else if (k === "tipo") c.tipo = el.value;
      else c[k] = C.num(el.value);
      salvar();
    }));
    $$("[data-cpdel]").forEach((b) => (b.onclick = async () => {
      const i = +b.closest("tr").dataset.i;
      if (!(await confirmar(`Excluir o cupom ${d.cupons[i].codigo}?`))) return;
      d.cupons.splice(i, 1); salvar(); telaCupons();
    }));
  }

  // ---------- CONFIGURAÇÕES ----------
  function telaConfig() {
    const c = D().config;
    const txt = (k, rot, extra = "", classe = "c6", dica = "") => `<div class="campo ${classe}"><label>${rot}</label><input data-c="${k}" value="${esc(c[k])}" ${extra}>${dica ? `<small>${dica}</small>` : ""}</div>`;
    const dinh = (k, rot, dica = "", classe = "c4") => `<div class="campo ${classe}"><label>${rot}</label><input data-c="${k}" data-tipo="num" inputmode="decimal" value="${fmtDin(c[k])}">${dica ? `<small>${dica}</small>` : ""}</div>`;
    const numero = (k, rot, dica = "", classe = "c3") => `<div class="campo ${classe}"><label>${rot}</label><input data-c="${k}" data-tipo="num" inputmode="decimal" value="${esc(fmtNum(c[k]))}">${dica ? `<small>${dica}</small>` : ""}</div>`;
    const sw = (k, rot) => `<div class="campo c6"><div class="linha-chave">${chave(`data-c="${k}" data-tipo="bool"`, !!c[k])} <span>${rot}</span></div></div>`;
    const PAGS = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Boleto", "Transferência", "Link de pagamento"];
    const extras = (c.pagamentos || []).filter((p) => !PAGS.includes(p));
    $("#tela").innerHTML = `
      <div class="cab"><div><h2>Configurações da loja</h2><span class="muted">Tudo aqui aparece no seu catálogo online. As alterações são salvas automaticamente.</span></div></div>
      <div class="painel"><h3>Identidade</h3><div class="form-grade">
        ${txt("nome", "Nome da loja *", 'maxlength="60"')}
        ${txt("slogan", "Frase curta (aparece abaixo do nome)")}
        <div class="campo"><label>Descrição curta (aparece abaixo da capa)</label><textarea data-c="descricao" rows="2">${esc(c.descricao)}</textarea></div>
        <div class="campo"><label>Sobre nós (abre no botão "Sobre nós" do topo)</label><textarea data-c="sobre" rows="5">${esc(c.sobre)}</textarea><small>Deixe vazio para esconder o botão.</small></div>
        <div class="campo c6"><label>Logo</label><div class="img-unica"><div class="prev" style="${bg(c.logo)}"></div><div><button class="btn sec peq" data-img="logo">Enviar logo</button> ${c.logo ? '<button class="btn sec peq" data-imgdel="logo">Remover</button>' : ""}<br><small class="muted">Quadrada, de preferência</small></div></div></div>
        <div class="campo c3"><label>Cor principal (topo)</label><div style="display:flex;gap:8px;align-items:center"><input type="color" data-c="corPrincipal" value="${esc(c.corPrincipal || "#b0306e")}" style="width:56px;height:38px;padding:2px"><span class="muted small">${esc(c.corPrincipal)}</span></div></div>
        <div class="campo c3"><label>Cor secundária (rodapé)</label><div style="display:flex;gap:8px;align-items:center"><input type="color" data-c="corSecundaria" value="${esc(c.corSecundaria || c.corPrincipal || "#b0306e")}" style="width:56px;height:38px;padding:2px"><span class="muted small">${esc(c.corSecundaria)}</span></div></div>
        ${txt("tituloDestaques", "Título da vitrine de destaques", 'placeholder="Ex.: NOVIDADES"')}
        ${txt("avisoTopo", "Aviso no topo da loja", 'placeholder="Ex.: Frete grátis acima de R$ 150"', "c12", "Deixe vazio para não mostrar.")}
      </div></div>
      <div class="painel"><h3>Capa da loja (fotos que alternam)</h3>
        <p class="muted small" style="margin-top:-4px">As fotos aparecem no topo da loja e trocam sozinhas. Tamanho ideal: 1500×500 (proporção 3:1). A primeira é a que aparece primeiro.</p>
        <div class="capas">${(c.capas || []).map((cp, k) => `<div class="capa-item">
          <div class="capa-img" style="${bg(cp.img)}"></div>
          <div class="capa-ctrl">
            <label class="rot">Ao clicar, abrir</label>
            <select class="inp" data-capalink="${k}"><option value="">Nada</option>
              <optgroup label="Categoria">${D().categorias.map((x) => `<option value="c:${esc(x.id)}" ${cp.link === "c:" + x.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</optgroup>
              <optgroup label="Produto">${D().produtos.map((x) => `<option value="p:${esc(x.id)}" ${cp.link === "p:" + x.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</optgroup></select>
            <div style="display:flex;gap:4px;margin-top:8px"><button class="icone" data-capa="esq" data-k="${k}">↑ Antes</button><button class="icone" data-capa="dir" data-k="${k}">↓ Depois</button><button class="icone" data-capa="del" data-k="${k}">Remover</button></div>
          </div></div>`).join("")}</div>
        <div style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap;margin-top:12px">
          <button class="btn" id="addCapa">+ Adicionar fotos da capa</button>
          <div class="campo" style="width:220px"><label>Trocar a foto a cada (segundos)</label><input data-c="intervaloCapa" data-tipo="num" inputmode="numeric" value="${esc(c.intervaloCapa ?? 15)}"></div>
        </div></div>
      <div class="painel"><h3>Contato</h3><div class="form-grade">
        ${txt("whatsapp", "WhatsApp que recebe os pedidos *", 'inputmode="tel" placeholder="(11) 91234-5678"', "c6", "Com DDD. Os pedidos chegam neste número.")}
        ${txt("instagram", "Instagram", 'placeholder="@sualoja"')}
        ${txt("tiktok", "TikTok", 'placeholder="@sualoja"')}
        ${txt("telefone", "Outro telefone", 'inputmode="tel"')}
        ${txt("razaoSocial", "Razão social")}
        ${txt("cnpj", "CNPJ")}
        ${txt("email", "E-mail", 'type="email"')}
        ${txt("horario", "Horário de atendimento")}
        ${txt("endereco", "Endereço (para retirada)", "", "c12")}
      </div></div>
      <div class="painel"><h3>Entrega e retirada</h3><div class="form-grade">
        ${sw("retirada", "Cliente pode retirar na loja")}
        ${sw("entrega", "Faço entregas")}
        ${sw("entregaACombinar", "Valor da entrega é combinado pelo WhatsApp (ignora a taxa abaixo)")}
        ${dinh("taxaEntrega", "Taxa de entrega (R$)")}
        ${dinh("entregaGratisAcima", "Entrega grátis a partir de (R$)", "Vazio = nunca grátis")}
        ${dinh("pedidoMinimo", "Pedido mínimo (R$)", "Vazio = sem mínimo")}
        ${txt("regioesEntrega", "Regiões atendidas / prazo", 'placeholder="Ex.: Entregamos em toda a cidade em até 24h"', "c12")}
      </div></div>
      <div class="painel"><h3>Envio para outras cidades e estados (Melhor Envio)</h3>
        <p class="muted small" style="margin-top:-4px">O cliente digita o CEP na sacola, o site mostra os fretes do Melhor Envio (Correios, Jadlog, Loggi…) com preço e prazo, e o valor entra no total e no Pix. A etiqueta você compra depois no painel do Melhor Envio, como já faz hoje.</p>
        <div class="form-grade">
        ${sw("envioAtivo", "Oferecer envio para outras cidades")}
        ${txt("envioUrl", "Endereço do serviço de frete", 'placeholder="https://frete-loja.seunome.workers.dev" autocomplete="off"', "c12", "É o endereço do Cloudflare Worker (veja o passo a passo abaixo).")}
        <div class="campo c3"><label>Peso padrão por item (g)</label><input data-c="envioPesoPadrao" data-tipo="gramas" inputmode="numeric" value="${esc(gramas(c.envioPesoPadrao))}"><small>Já com a embalagem.</small></div>
        ${numero("envioAltura", "Altura (cm)")}
        ${numero("envioLargura", "Largura (cm)")}
        ${numero("envioComprimento", "Comprimento (cm)")}
        <div class="campo c12"><small class="muted">Medidas usadas para produtos sem peso/medidas próprios (dá para definir em cada produto). O Melhor Envio junta tudo numa caixa e calcula.</small></div>
        ${numero("envioPrazoExtra", "Dias para postar", "Somados ao prazo da transportadora.", "c4")}
        ${dinh("envioGratisAcima", "Frete grátis a partir de (R$)", "Vazio = nunca grátis. Você paga o frete.")}
        ${txt("envioTexto", "Aviso para o cliente", 'placeholder="Ex.: Postamos em até 1 dia útil após o pagamento"', "c4")}
        <div class="campo c12"><label>Testar</label><div style="display:flex;gap:8px;max-width:420px"><input id="cepTeste" inputmode="numeric" placeholder="CEP de destino, ex.: 01001-000"><button class="btn sec" id="testarFrete">Calcular</button></div><div id="resFrete" class="muted small" style="margin-top:6px"></div></div>
        </div>
        <details style="margin-top:10px"><summary><b>Passo a passo para ligar (uma vez só, grátis)</b></summary><ol class="passos" style="margin-top:8px">
          <li><b>Token do Melhor Envio:</b> entre em <a href="https://app.melhorenvio.com.br" target="_blank" rel="noopener">app.melhorenvio.com.br</a> → menu <i>Integrações</i> → <i>Permissões de acesso</i> → <i>Gerar novo token</i>. Dê um nome (ex.: Site) e marque <b>só</b> a permissão <b>shipping-calculate</b> (cotação de fretes). Copie o token.</li>
          <li><b>Conta na Cloudflare:</b> crie em <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">dash.cloudflare.com/sign-up</a> (grátis, sem cartão).</li>
          <li><b>Criar o serviço:</b> no menu <i>Workers &amp; Pages</i> → <i>Create</i> → <i>Create Worker</i> (modelo "Hello World"), dê o nome <b>frete-loja</b> e clique em <i>Deploy</i>. Depois clique em <i>Edit code</i>, apague tudo, cole o código (botão abaixo) e clique em <i>Deploy</i>.
            <div style="margin-top:6px"><button class="btn sec peq" id="copiarWorker">Copiar código do serviço</button></div></li>
          <li><b>Variáveis:</b> no Worker, <i>Settings</i> → <i>Variables and Secrets</i> → <i>Add</i>:<br>
            <code>ME_TOKEN</code> (tipo <b>Secret</b>) = o token do passo 1<br>
            <code>CEP_ORIGEM</code> = o CEP de onde você posta (ex.: 30170131)<br>
            <code>EMAIL</code> = seu e-mail (o Melhor Envio pede para identificar quem consulta)<br>
            Clique em <i>Deploy</i> para salvar.</li>
          <li><b>Aqui no painel:</b> cole o endereço do Worker (aparece no topo dele, termina em <i>.workers.dev</i>) no campo acima, ligue a chave "Oferecer envio" e teste com um CEP de outra cidade. Depois, publique a loja.</li>
        </ol><p class="muted small">O token fica guardado só na Cloudflare, nunca no site. Ele só consegue fazer cotações: não compra etiquetas nem mexe no seu saldo.</p></details>
      </div>
      <div class="painel"><h3>Pagamento</h3><div class="form-grade">
        <div class="campo"><label>Formas aceitas</label><div style="display:flex;flex-wrap:wrap;gap:6px 18px">
          ${PAGS.map((p) => `<label class="linha-chave" style="padding:2px 0">${chave(`data-pag="${esc(p)}"`, (c.pagamentos || []).includes(p))} ${esc(p)}</label>`).join("")}</div></div>
        <div class="campo c6"><label>Outras formas (separe por vírgula)</label><input id="pagExtras" value="${esc(extras.join(", "))}"></div>
        <div class="sep">Pix com QR Code automático <span class="muted small" style="font-weight:400">(o cliente que escolher Pix recebe o QR Code e o "copia e cola" com o valor exato do pedido)</span></div>
        <div class="campo c3"><label>Tipo da chave Pix</label><select data-c="tipoChavePix"><option value="">Selecione…</option>${[["cpf", "CPF"], ["cnpj", "CNPJ"], ["telefone", "Celular"], ["email", "E-mail"], ["aleatoria", "Chave aleatória"]].map(([v, t]) => `<option value="${v}" ${c.tipoChavePix === v ? "selected" : ""}>${t}</option>`).join("")}</select></div>
        <div class="campo c5" style="grid-column:span 5"><label>Chave Pix</label><input data-c="chavePix" value="${esc(c.chavePix)}" autocomplete="off"><small id="pixAviso"></small></div>
        ${txt("pixNome", "Nome de quem recebe", 'maxlength="25" placeholder="Como está no banco"', "c4", "Até 25 letras.")}
        ${txt("pixCidade", "Cidade de quem recebe", 'maxlength="15" placeholder="Ex.: Belo Horizonte"', "c4", "Até 15 letras.")}
        <div class="campo c8"><label>Teste</label><div id="pixTeste" class="muted small">Preencha tipo e chave para testar.</div></div>
      </div></div>
      <div class="painel"><h3>Funcionamento do catálogo</h3><div class="form-grade">
        ${sw("lojaFechada", "Loja fechada (mostra um aviso, pedidos continuam possíveis)")}
        ${sw("mostrarEstoque", "Mostrar quantidade em estoque ao cliente")}
        ${sw("ocultarEsgotados", "Esconder produtos esgotados")}
        ${sw("pedirTelefone", "Pedir telefone do cliente")}
        ${sw("pedirCpf", "Pedir CPF do cliente")}
        ${txt("mensagemFechada", "Mensagem de loja fechada", "", "c12")}
        ${txt("mensagemFinal", "Mensagem depois de enviar o pedido", "", "c12")}
      </div></div>`;
    $$("[data-c]").forEach((el) => {
      const ev = el.type === "color" || el.type === "checkbox" ? "change" : "input";
      el.addEventListener(ev, () => {
        const k = el.dataset.c;
        c[k] = el.dataset.tipo === "bool" ? el.checked : el.dataset.tipo === "num" ? C.num(el.value) : el.dataset.tipo === "gramas" ? (C.num(el.value) === null ? null : C.num(el.value) / 1000) : el.value.trim();
        if (el.type === "color") el.nextElementSibling.textContent = el.value;
        salvar();
      });
    });
    const testarPix = () => {
      const aviso = $("#pixAviso"), teste = $("#pixTeste");
      if (!aviso) return;
      if (!c.chavePix && !c.tipoChavePix) { aviso.textContent = ""; teste.textContent = "Preencha tipo e chave para testar."; return; }
      const erro = !c.tipoChavePix ? "Escolha o tipo da chave" : C.validarChavePix(c.chavePix, c.tipoChavePix);
      aviso.textContent = erro || "✓ Chave válida: " + C.chavePix(c.chavePix, c.tipoChavePix);
      aviso.style.color = erro ? "var(--red)" : "var(--green)";
      if (erro) { teste.textContent = "O QR Code aparece quando a chave estiver correta."; return; }
      const codigo = C.codigoPix(c, 1, "TESTE");
      let svg = "";
      try { const q = qrcode(0, "M"); q.addData(codigo); q.make(); svg = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); } catch (e) { /* sem QR */ }
      teste.innerHTML = `<div style="display:flex;gap:12px;align-items:center"><div style="width:120px;flex:none">${svg}</div>
        <div>QR Code de teste de <b>R$ 1,00</b>. Leia com o app do seu banco e confira se aparece o seu nome antes de usar.<br><span style="word-break:break-all;font-family:Consolas,monospace;font-size:11px">${esc(codigo)}</span></div></div>`;
    };
    $$("[data-c]").forEach((el) => el.addEventListener(el.tagName === "SELECT" ? "change" : "input", testarPix));
    $("#testarFrete").onclick = testarFrete;
    $("#copiarWorker").onclick = async () => {
      const b64 = window.SITE_FILES && window.SITE_FILES["worker/frete-melhorenvio.js"];
      if (!b64) return toast("Código não encontrado. Abra o arquivo worker/frete-melhorenvio.js da pasta da loja.", true);
      const codigo = new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
      try { await navigator.clipboard.writeText(codigo); toast("Código copiado. Cole no editor do Worker."); }
      catch (e) { modal(`<h3>Código do serviço de frete</h3><p class="muted small">Selecione tudo (Ctrl+A), copie (Ctrl+C) e cole no editor do Worker.</p><textarea style="width:100%;height:50vh;font-family:Consolas,monospace;font-size:12px" readonly>${esc(codigo)}</textarea><div class="modal-rodape"><button class="btn" onclick="document.getElementById('modal').hidden=true;document.body.style.overflow=''">Fechar</button></div>`); }
    };
    testarPix();
    const salvarPags = () => {
      const marcadas = $$("[data-pag]").filter((x) => x.checked).map((x) => x.dataset.pag);
      const outras = $("#pagExtras").value.split(",").map((s) => s.trim()).filter(Boolean);
      c.pagamentos = [...marcadas, ...outras]; salvar();
    };
    $$("[data-pag]").forEach((el) => (el.onchange = salvarPags));
    $("#pagExtras").oninput = salvarPags;
    $$("[data-img]").forEach((b) => (b.onclick = async () => {
      const [a] = await escolherArquivo("image/*");
      if (!a) return;
      try { c[b.dataset.img] = await novaImagem(a, b.dataset.img, 600); salvar(); telaConfig(); }
      catch (e) { toast(e.message, true); }
    }));
    c.capas = c.capas || [];
    $("#addCapa").onclick = async () => {
      const arqs = await escolherArquivo("image/*", true);
      if (!arqs.length) return;
      toast("Processando fotos…");
      for (const a of arqs) {
        try { c.capas.push({ img: await novaImagem(a, "capa", 1800), link: "" }); } catch (e) { toast(a.name + ": " + e.message, true); }
      }
      salvar(); telaConfig();
    };
    $$("[data-capa]").forEach((b) => (b.onclick = () => {
      const k = +b.dataset.k, l = c.capas;
      if (b.dataset.capa === "del") l.splice(k, 1);
      if (b.dataset.capa === "esq" && k > 0) [l[k - 1], l[k]] = [l[k], l[k - 1]];
      if (b.dataset.capa === "dir" && k < l.length - 1) [l[k + 1], l[k]] = [l[k], l[k + 1]];
      salvar(); telaConfig();
    }));
    $$("[data-capalink]").forEach((s) => (s.onchange = () => { c.capas[+s.dataset.capalink].link = s.value; salvar(); }));
    $$("[data-imgdel]").forEach((b) => (b.onclick = () => { c[b.dataset.imgdel] = ""; salvar(); telaConfig(); }));
  }

  // ---------- IMPORTAR / EXPORTAR ----------
  const COLUNAS = ["codigo", "nome", "marca", "categoria", "preco", "preco_promocional", "estoque", "descricao", "visivel", "destaque", "variacao_nome", "variacoes"];

  function telaImportar() {
    $("#tela").innerHTML = `
      <div class="cab"><div><h2>Importar e exportar</h2><span class="muted">Traga produtos de uma planilha ou guarde uma cópia de segurança.</span></div></div>
      <div class="painel"><h3>Importar planilha de produtos (CSV)</h3>
        <p class="muted">Salve sua planilha do Excel como <b>CSV</b>. A primeira linha deve ter os nomes das colunas. Colunas aceitas:<br>
        <code>${COLUNAS.join(", ")}</code><br>
        Produtos com o mesmo <b>código</b> são atualizados; os demais são criados. Na coluna <code>variacoes</code>, separe as opções por <code>|</code> (ex.: <code>Vermelho|Nude|Vinho</code>).</p>
        <button class="btn" id="impCsv">Escolher arquivo CSV</button> <button class="btn sec" id="modeloCsv">Baixar modelo</button></div>
      <div class="painel"><h3>Exportar produtos para planilha</h3><p class="muted">Gera um CSV que abre no Excel.</p><button class="btn sec" id="expCsv">Exportar CSV</button></div>
      <div class="painel"><h3>Cópia de segurança completa</h3><p class="muted">Inclui configurações, categorias, cupons, produtos e as fotos ainda não publicadas.</p>
        <button class="btn sec" id="expJson">Baixar cópia de segurança</button> <button class="btn sec" id="impJson">Restaurar cópia de segurança</button></div>`;
    $("#modeloCsv").onclick = () => baixar("modelo-produtos.csv", "﻿" + paraCsv([COLUNAS, ["BAT001", "Batom Matte", "Marca X", "Lábios", "39,90", "29,90", "", "Descrição do produto", "sim", "não", "Cor", "Vermelho|Nude|Vinho"]]), "text/csv");
    $("#expCsv").onclick = () => {
      const linhas = [COLUNAS].concat(D().produtos.map((p) => [p.codigo, p.nome, p.marca, nomeCat(p.categoriaId), fmtNum(p.preco), fmtNum(p.precoPromo), fmtNum(p.estoque), p.descricao, p.ativo !== false ? "sim" : "não", p.destaque ? "sim" : "não", p.variacaoNome, (p.variacoes || []).map((v) => v.nome).join("|")]));
      baixar("produtos.csv", "﻿" + paraCsv(linhas), "text/csv");
    };
    $("#expJson").onclick = () => baixar(`loja-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ dados: D(), pendentes: est.pendentes }), "application/json");
    $("#impJson").onclick = async () => {
      const [a] = await escolherArquivo(".json,application/json");
      if (!a) return;
      try {
        const j = JSON.parse(await a.text());
        const dados = j.dados || j;
        if (!dados.produtos) throw new Error("arquivo não é uma cópia da loja");
        if (!(await confirmar("Substituir todos os dados atuais pela cópia de segurança?", "Restaurar"))) return;
        est.dados = C.normalizarDados(dados);
        Object.assign(est.pendentes, j.pendentes || {});
        salvar(); toast("Cópia restaurada"); ir("produtos");
      } catch (e) { toast("Não foi possível restaurar: " + e.message, true); }
    };
    $("#impCsv").onclick = async () => {
      const [a] = await escolherArquivo(".csv,text/csv");
      if (!a) return;
      try { const r = importarCsv(await lerTexto(a)); salvar(); toast(`${r.novos} produto(s) criado(s), ${r.atualizados} atualizado(s)`); ir("produtos"); }
      catch (e) { toast("Erro ao importar: " + e.message, true); }
    };
  }

  async function lerTexto(arquivo) {
    const buf = await arquivo.arrayBuffer();
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder("windows-1252").decode(buf); }  // CSV salvo pelo Excel em português
  }

  function lerCsv(texto) {
    texto = texto.replace(/^﻿/, "");
    const primeira = texto.split(/\r?\n/)[0];
    const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ";" : ",";
    const linhas = []; let linha = [], campo = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (aspas) {
        if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (ch === '"') aspas = false;
        else campo += ch;
      } else if (ch === '"') aspas = true;
      else if (ch === sep) { linha.push(campo); campo = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && texto[i + 1] === "\n") i++;
        linha.push(campo); campo = "";
        if (linha.some((x) => x.trim())) linhas.push(linha);
        linha = [];
      } else campo += ch;
    }
    linha.push(campo);
    if (linha.some((x) => x.trim())) linhas.push(linha);
    return linhas;
  }

  function importarCsv(texto) {
    const linhas = lerCsv(texto);
    if (linhas.length < 2) throw new Error("planilha vazia");
    const cab = linhas[0].map((h) => C.normalizar(h).trim().replace(/[\s-]+/g, "_"));
    const ALIAS = { produto: "nome", descricao_do_produto: "nome", sku: "codigo", cod: "codigo", codigo_de_barras: "codigo", referencia: "codigo", valor: "preco", preco_de_venda: "preco", valor_venda: "preco", promocao: "preco_promocional", preco_promo: "preco_promocional", quantidade: "estoque", qtd: "estoque", saldo: "estoque", grupo: "categoria", ativo: "visivel", observacao: "descricao" };
    const idx = {};
    cab.forEach((h, i) => { const k = ALIAS[h] || h; if (idx[k] === undefined) idx[k] = i; });
    if (idx.nome === undefined) throw new Error('falta a coluna "nome"');
    const d = D();
    const simNao = (v, padrao) => (v === undefined || v === "" ? padrao : /^(s|sim|1|true|x|yes)$/i.test(String(v).trim()));
    let novos = 0, atualizados = 0;
    linhas.slice(1).forEach((l) => {
      const v = (k) => (idx[k] === undefined ? undefined : (l[idx[k]] || "").trim());
      const nome = v("nome");
      if (!nome) return;
      const codigo = v("codigo") || "";
      let p = codigo ? d.produtos.find((x) => x.codigo && x.codigo.toLowerCase() === codigo.toLowerCase()) : null;
      if (p) atualizados++;
      else { p = { id: C.id("p"), imagens: [], variacoes: [], ativo: true, destaque: false, estoque: null }; d.produtos.push(p); novos++; }
      p.nome = nome; p.codigo = codigo || p.codigo || "";
      if (v("marca") !== undefined) p.marca = v("marca");
      if (v("descricao") !== undefined) p.descricao = v("descricao");
      if (v("preco") !== undefined) p.preco = C.num(v("preco"));
      if (v("preco_promocional") !== undefined) p.precoPromo = C.num(v("preco_promocional"));
      if (v("estoque") !== undefined) p.estoque = C.num(v("estoque"));
      p.ativo = simNao(v("visivel"), p.ativo !== false);
      p.destaque = simNao(v("destaque"), !!p.destaque);
      const cat = v("categoria");
      if (cat) {
        let c = d.categorias.find((x) => C.normalizar(x.nome) === C.normalizar(cat));
        if (!c) { c = { id: C.id("c"), nome: cat, ativa: true }; d.categorias.push(c); }
        p.categoriaId = c.id;
      }
      if (v("variacao_nome") !== undefined && v("variacao_nome")) p.variacaoNome = v("variacao_nome");
      const vs = v("variacoes");
      if (vs) {
        const antigas = p.variacoes || [];
        p.variacoes = vs.split("|").map((s) => s.trim()).filter(Boolean).map((nome) => antigas.find((a) => a.nome === nome) || { id: C.id("v"), nome, preco: null, estoque: null, ativa: true });
        if (!p.variacaoNome) p.variacaoNome = "Opção";
        p.estoque = null;
      }
    });
    est.dados = C.normalizarDados(d);
    return { novos, atualizados };
  }

  function paraCsv(linhas) {
    return linhas.map((l) => l.map((x) => { const s = String(x ?? ""); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(";")).join("\r\n");
  }
  function baixar(nome, conteudo, tipo) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo + ";charset=utf-8" }));
    a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- PUBLICAR ----------
  function telaPublicar() {
    const con = conexao.get();
    const det = JSON.parse(localStorage.getItem("lojaDetectado") || "null");
    if (con && con.token) {
      const g = gh();
      $("#tela").innerHTML = `
        <div class="cab"><div><h2>Publicar online</h2><span class="muted">Sua loja fica no GitHub Pages, de graça.</span></div></div>
        <div class="painel"><span class="muted small">Endereço da sua loja</span>
          <div class="destaque-url"><a href="${esc(g.urlSite())}" target="_blank" rel="noopener">${esc(g.urlSite())}</a></div>
          <div style="margin-top:6px" class="muted small">Painel para cadastrar de qualquer lugar (celular inclusive): <a href="${esc(g.urlSite())}admin.html" target="_blank" rel="noopener">${esc(g.urlSite())}admin.html</a><br>Lá ele vai pedir o mesmo token uma vez por aparelho.</div>
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn" id="pub2">Publicar alterações agora</button>
            <button class="btn sec" id="copiarLink">Copiar link da loja</button>
            <button class="btn sec" id="baixarRemoto">Descartar rascunho e baixar a versão publicada</button>
          </div>
          <div id="logPub"></div></div>
        ${externas().length ? `<div class="painel"><h3>Fotos guardadas na RediRedi</h3>
          <p class="muted">${externas().length} fotos ainda são carregadas dos servidores da RediRedi. Elas funcionam, mas somem se a sua conta de lá for encerrada. Copie-as para o seu site (leva alguns minutos; pode fechar e continuar depois que ele retoma de onde parou).</p>
          <button class="btn" id="copiarFotos">Copiar fotos para o meu site</button><div id="logFotos"></div></div>` : ""}
        <div class="painel"><h3>Conexão</h3>
          <p>Conta GitHub: <b>${esc(con.dono)}</b> · Repositório: <b>${esc(con.repo)}</b>${est.publicadoEm ? ` · Última publicação: ${new Date(est.publicadoEm).toLocaleString("pt-BR")}` : ""}</p>
          <p class="muted small">Depois de publicar, a loja atualiza em 1 a 2 minutos. Se não aparecer, recarregue a página da loja.</p>
          <button class="btn perigo" id="desconectar">Desconectar este computador</button></div>
        ${painelDominio(con)}`;
      ligarPainelDominio(con);
      $("#pub2").onclick = publicar;
      if ($("#copiarFotos")) $("#copiarFotos").onclick = copiarFotos;
      $("#copiarLink").onclick = async () => { try { await navigator.clipboard.writeText(g.urlSite()); toast("Link copiado"); } catch (e) { prompt("Copie:", g.urlSite()); } };
      $("#baixarRemoto").onclick = async () => {
        if (!(await confirmar("Descartar as alterações não publicadas e baixar a versão que está no ar?", "Descartar"))) return;
        try {
          const txt = await g.lerArquivo("dados/loja.json");
          if (!txt) throw new Error("a loja ainda não foi publicada");
          est.dados = C.normalizarDados(JSON.parse(txt)); est.pendentes = {}; est.alterado = false; salvar(false); toast("Versão publicada carregada"); ir("produtos");
        } catch (e) { toast(e.message, true); }
      };
      $("#desconectar").onclick = async () => {
        if (!(await confirmar("Desconectar? A loja continua no ar; você só precisará colar o token de novo para publicar daqui.", "Desconectar"))) return;
        conexao.set(null); atualizarStatus(); telaPublicar();
      };
      return;
    }
    $("#tela").innerHTML = `
      <div class="cab"><div><h2>Colocar a loja no ar (grátis)</h2><span class="muted">Hospedagem gratuita no GitHub Pages, com endereço do tipo <b>seunome.github.io/loja</b>.${dominioLoja() ? ` A loja vai abrir no seu domínio <b>${esc(dominioLoja())}</b> (configure o DNS no registro.br depois de publicar).` : ""}</span></div></div>
      <div class="painel"><ol class="passos">
        <li><b>Crie uma conta gratuita no GitHub</b><br><span class="muted">Acesse <a href="https://github.com/signup" target="_blank" rel="noopener">github.com/signup</a>. O nome de usuário escolhido vira parte do endereço da loja (ex.: <i>belezadamaria</i>.github.io), então escolha algo com o nome da loja.</span></li>
        <li><b>Gere a chave de acesso (token)</b><br><span class="muted">Já logado, abra <a href="https://github.com/settings/tokens/new?scopes=repo&description=Painel%20da%20loja" target="_blank" rel="noopener">este link</a>. Em <i>Expiration</i> escolha <b>No expiration</b>, deixe marcado <b>repo</b>, clique em <b>Generate token</b> no fim da página e copie o código que começa com <code>ghp_</code>.</span></li>
        <li><b>Cole aqui e coloque no ar</b>
          <div class="form-grade" style="margin-top:8px">
            <div class="campo c8"><label>Token</label><input id="token" type="password" placeholder="ghp_…" autocomplete="off"></div>
            <div class="campo c4"><label>Nome do site</label><input id="repo" value="${esc((det && det.repo) || "loja")}"><small>Só letras minúsculas, números e hífen.</small></div>
          </div>
          <button class="btn verde" id="conectar" style="margin-top:12px">Colocar minha loja no ar</button>
          <div id="logPub"></div></li>
      </ol>
      <p class="muted small">O token fica guardado só neste navegador e serve apenas para publicar a loja. Não compartilhe com ninguém.</p></div>`;
    $("#conectar").onclick = conectar;
  }

  // ---------- domínio próprio ----------
  const IPS_GITHUB = ["185.199.108.153", "185.199.109.153", "185.199.110.153", "185.199.111.153"];
  function painelDominio(con) {
    const dom = dominioLoja();
    const alvo = con.dono.toLowerCase() + ".github.io";
    const linha = (tipo, nome, valor) => `<tr><td><b>${tipo}</b></td><td>${esc(nome)}</td><td><code>${esc(valor)}</code></td></tr>`;
    return `<div class="painel"><h3>Domínio próprio</h3>
      <div class="form-grade">
        <div class="campo c6"><label>Seu domínio</label><input id="dominio" value="${esc(dom)}" placeholder="ex.: minhaloja.com.br" autocomplete="off"><small>Deixe vazio para usar só o endereço gratuito do GitHub.</small></div>
        <div class="campo c6" style="display:flex;align-items:end;gap:8px"><button class="btn" id="salvarDominio">Salvar e publicar</button><button class="btn sec" id="verDominio" ${dom ? "" : "disabled"}>Verificar domínio</button></div>
      </div>
      ${dom ? `<p style="margin-top:12px"><b>No registro.br</b> (registro.br → entrar → clique em <b>${esc(dom)}</b> → <b>DNS</b> → <b>Editar zona</b>), crie estes registros e salve:</p>
      <div class="tabela" style="max-width:640px"><table><thead><tr><th>Tipo</th><th>Nome</th><th>Dados</th></tr></thead><tbody>
        ${IPS_GITHUB.map((ip) => linha("A", "(deixe vazio)", ip)).join("")}
        ${linha("CNAME", "www", alvo + ".")}
      </tbody></table></div>
      <p class="muted small">Se o registro.br pedir para "utilizar os DNS do Registro.br" antes de editar a zona, aceite. Apague registros A ou CNAME antigos que apontem para outro lugar (por exemplo, para a RediRedi). A mudança leva de alguns minutos a algumas horas; o cadeado de segurança (https) é ativado pelo GitHub logo depois, e o painel liga ele sozinho na próxima publicação.</p>
      <div id="logDominio"></div>` : ""}</div>`;
  }
  function ligarPainelDominio(con) {
    $("#salvarDominio").onclick = async () => {
      const bruto = $("#dominio").value.trim();
      const dom = C.dominioValido(bruto);
      if (bruto && !dom) return toast("Domínio inválido. Escreva só o endereço, ex.: minhaloja.com.br", true);
      if (dom !== dominioLoja() && !(await confirmar(dom ? `Ligar a loja ao domínio ${dom}? Enquanto o DNS do registro.br não estiver configurado, a loja não abre (nem pelo endereço do GitHub, que passa a redirecionar para o domínio).` : "Voltar a usar só o endereço gratuito do GitHub?", "Continuar"))) return;
      D().config.dominio = dom; est.alterado = true; salvar();
      await publicar();
      telaPublicar();
    };
    if ($("#verDominio")) $("#verDominio").onclick = () => verificarDominio(con);
  }
  async function verificarDominio(con) {
    const dom = dominioLoja(), box = $("#logDominio");
    if (!dom || !box) return;
    box.innerHTML = '<div class="log"></div>';
    const log = (m) => { box.firstChild.textContent += m + "\n"; };
    log("Verificando " + dom + "…");
    const dns = async (nome, tipo) => { try { const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(nome)}&type=${tipo}`, { cache: "no-store" }); const j = await r.json(); return (j.Answer || []).map((a) => String(a.data).replace(/\.$/, "").toLowerCase()); } catch (e) { return null; } };
    const a = await dns(dom, "A"), w = await dns("www." + dom, "CNAME");
    if (a === null) log("Não consegui consultar o DNS agora (sem internet?).");
    else {
      const certos = IPS_GITHUB.filter((ip) => a.includes(ip)).length, errados = a.filter((ip) => !IPS_GITHUB.includes(ip));
      log(certos === 4 && !errados.length ? "✓ Registros A corretos" : `✗ Registros A: ${a.length ? a.join(", ") : "nenhum"} (precisam ser os 4 do GitHub${errados.length ? "; apague " + errados.join(", ") : ""})`);
      const alvo = con.dono.toLowerCase() + ".github.io";
      log(w && w.includes(alvo) ? "✓ www aponta para o GitHub" : `✗ www ainda não aponta para ${alvo}`);
    }
    const st = await gh().statusPages();
    if (!st) log("O site ainda não está ativo no GitHub. Clique em Publicar.");
    else {
      log(st.cname === dom ? "✓ Domínio registrado no GitHub" : "✗ O GitHub ainda não conhece o domínio. Clique em Salvar e publicar.");
      const cert = st.https_certificate && st.https_certificate.state;
      log(st.https_enforced ? "✓ Cadeado (https) ativo" : cert === "approved" ? "Cadeado pronto; será ligado na próxima publicação." : "Cadeado (https): aguardando o GitHub (" + (cert || "depois que o DNS estiver certo") + ")");
      if (!st.https_enforced && cert === "approved" && (await gh().forcarHttps())) log("✓ Cadeado (https) ativado agora");
    }
  }
  async function configurarDominio(g, log) {
    try {
      const st = await g.statusPages();
      const atual = (st && st.cname) || "";
      if ((g.dominio || "") !== atual) { log(g.dominio ? "Ligando o domínio " + g.dominio + "…" : "Removendo o domínio próprio…"); await g.definirDominio(g.dominio); }
      else if (g.dominio && st && !st.https_enforced && (await g.forcarHttps())) log("Cadeado de segurança (https) ativado.");
    } catch (e) { log("Aviso: o site foi publicado, mas não consegui ligar o domínio agora (" + e.message + "). Publique de novo mais tarde."); }
  }

  function logger() {
    const box = $("#logPub");
    if (box) box.innerHTML = '<div class="log"></div>';
    const el = box && box.firstChild;
    return (m) => { if (el) { el.textContent += m + "\n"; el.scrollTop = 1e9; } };
  }

  async function conectar() {
    const token = $("#token").value.trim();
    const repo = $("#repo").value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
    if (!token) return toast("Cole o token", true);
    if (!repo) return toast("Informe o nome do site", true);
    const btn = $("#conectar"); btn.disabled = true;
    const log = logger();
    try {
      log("Verificando o token…");
      const u = await new GitHub(token, "", "").usuario();
      log("Conta: " + u.login);
      const g = new GitHub(token, u.login, repo);
      await g.garantirRepo(log);
      conexao.set({ token, dono: u.login, repo });
      est.baseRemota = g.urlBruta();
      const existente = await g.lerArquivo("dados/loja.json");
      if (existente && !(await confirmar("Esse site já tem uma loja publicada. Substituir pelos dados deste computador? (Cancelar = baixar a loja publicada para cá)", "Substituir"))) {
        est.dados = C.normalizarDados(JSON.parse(existente)); est.pendentes = {}; est.alterado = false; salvar(false);
        toast("Loja publicada carregada"); telaPublicar(); return;
      }
      await publicar(log);
    } catch (e) {
      log("ERRO: " + e.message);
      toast(e.status === 401 ? "Token inválido. Gere outro e cole de novo." : "Não deu certo: " + e.message, true);
    } finally { btn.disabled = false; }
  }

  // ---------- copiar fotos externas (RediRedi) para o próprio site ----------
  function externas() {
    const d = D(), s = new Set();
    const add = (u) => { if (u && /^https?:\/\//.test(u)) s.add(u); };
    d.produtos.forEach((p) => p.imagens.forEach(add));
    add(d.config.logo);
    (d.config.capas || []).forEach((c) => add(c.img));
    return [...s];
  }
  function trocarImagem(de, para) {
    const d = D();
    d.produtos.forEach((p) => { p.imagens = p.imagens.map((i) => (i === de ? para : i)); });
    if (d.config.logo === de) d.config.logo = para;
    (d.config.capas || []).forEach((c) => { if (c.img === de) c.img = para; });
  }
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
  function paraBase64(blob) {
    return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => falha(r.error); r.readAsDataURL(blob); });
  }

  let copiando = false;
  async function copiarFotos() {
    const g = gh();
    if (!g || copiando) return;
    copiando = true;
    const btn = $("#copiarFotos"); if (btn) btn.disabled = true;
    let texto = "";
    const log = (m) => {    // a tela pode ser redesenhada durante a cópia: escreve sempre na caixa atual
      texto += m + "\n";
      const box = $("#logFotos");
      if (!box) return;
      if (!box.firstChild) box.innerHTML = '<div class="log"></div>';
      box.firstChild.textContent = texto; box.firstChild.scrollTop = 1e9;
      const b = $("#copiarFotos"); if (b) b.disabled = copiando;
    };
    const lista = externas();
    const LOTE = 25;
    let feitas = 0, falhas = 0;
    try {
      await g.garantirRepo();
      if (est.alterado || Object.keys(est.pendentes).length) { log("Publicando antes as alterações pendentes…"); await publicar(log); }
      for (let i = 0; i < lista.length; i += LOTE) {
        const lote = lista.slice(i, i + LOTE);
        const entradas = [], trocas = [];
        for (const url of lote) {
          const nome = (url.split("?")[0].split("/").pop() || C.id()).replace(/\.[a-z0-9]+$/i, "").replace(/[^a-zA-Z0-9_-]/g, "").slice(-60);
          let tentativa = 0;
          while (true) {
            try {
              const resp = await fetch(url, { mode: "cors" });
              if (!resp.ok) throw Object.assign(new Error("download " + resp.status), { pular: true });
              const blob = await resp.blob();
              const ext = /webp/.test(blob.type) ? "webp" : /png/.test(blob.type) ? "png" : "jpg";
              const caminho = `img/rr-${nome}.${ext}`;
              const sha = await g.criarBlob(await paraBase64(blob));
              entradas.push({ path: caminho, sha }); trocas.push([url, caminho]);
              break;
            } catch (e) {
              if (e.pular || ++tentativa > 3) { falhas++; log("Pulei uma foto (" + e.message + ")"); break; }
              const pausa = e.status === 403 || e.status === 429 ? 65000 : 5000;
              log(`GitHub pediu uma pausa; tentando de novo em ${Math.round(pausa / 1000)} s…`);
              await esperar(pausa);
            }
          }
          await esperar(400);
        }
        if (entradas.length) {
          trocas.forEach(([de, para]) => trocarImagem(de, para));
          const dados = JSON.parse(JSON.stringify(D()));
          dados.atualizadoEm = new Date().toISOString();
          await g.commitArvore(entradas, { "dados/loja.json": JSON.stringify(dados) }, `Fotos copiadas (${feitas + entradas.length}/${lista.length})`);
          feitas += entradas.length;
          idbSet("rascunho", est).catch(() => {});
        }
        log(`${feitas} de ${lista.length} fotos copiadas`);
      }
      log(falhas ? `Concluído, com ${falhas} foto(s) que não puderam ser copiadas.` : "Pronto! Todas as fotos agora estão no seu site.");
      toast("Fotos copiadas para o seu site");
    } catch (e) {
      log("ERRO: " + e.message + "\nO que já foi copiado está salvo. Clique de novo para continuar.");
      toast("A cópia parou: " + e.message, true);
    } finally {
      copiando = false;
      { const b = $("#copiarFotos"); if (b) b.disabled = false; }
      atualizarStatus();
    }
  }

  function imagensUsadas() {
    const d = D(), s = new Set();
    d.produtos.forEach((p) => p.imagens.forEach((i) => s.add(i)));
    if (d.config.logo) s.add(d.config.logo);
    if (d.config.banner) s.add(d.config.banner);
    (d.config.capas || []).forEach((cp) => cp.img && s.add(cp.img));
    return s;
  }

  async function publicar(logExterno) {
    const g = gh();
    if (!g) { ir("publicar"); return; }
    const btns = [$("#btnPublicar"), $("#pub2")].filter(Boolean);
    btns.forEach((b) => (b.disabled = true));
    const log = typeof logExterno === "function" ? logExterno : ($("#logPub") ? logger() : (m) => toast(m));
    try {
      if (!C.whatsNumero(D().config.whatsapp)) toast("Atenção: configure o WhatsApp da loja para receber pedidos.", true);
      await g.garantirRepo(log);
      const usadas = imagensUsadas();
      const arquivos = {};
      if (window.SITE_FILES) {
        Object.entries(window.SITE_FILES).forEach(([c, b64]) => { arquivos[c] = { base64: b64 }; });
        arquivos["js/bundle.js"] = { texto: "window.SITE_FILES=" + JSON.stringify(window.SITE_FILES) + ";\n" };
      }
      arquivos[".nojekyll"] = { texto: "" };
      if (g.dominio) arquivos["CNAME"] = { texto: g.dominio + "\n" };
      const dados = JSON.parse(JSON.stringify(D()));
      dados.atualizadoEm = new Date().toISOString();
      arquivos["dados/loja.json"] = { texto: JSON.stringify(dados) };
      Object.entries(est.pendentes).forEach(([c, url]) => { if (usadas.has(c)) arquivos[c] = { base64: url.split(",")[1] }; });
      log("Publicando…");
      const r = await g.commit(arquivos, "Atualização da loja " + new Date().toLocaleString("pt-BR"), { apagarPrefixo: "img/", manter: usadas }, log);
      log(r.semMudancas ? "Nada mudou desde a última publicação." : "Arquivos enviados.");
      log("Ativando o site…");
      await g.ativarPages();
      await configurarDominio(g, log);
      Object.entries(est.pendentes).forEach(([c, url]) => { cacheImg[c] = url; });
      est.pendentes = {}; est.alterado = false; est.publicadoEm = Date.now(); est.baseRemota = g.urlBruta();
      salvar(false);
      log("Pronto! Endereço: " + g.urlSite() + "\n(na primeira vez pode levar até 2 minutos para abrir)");
      toast("Loja publicada!");
      if (aba === "publicar") setTimeout(telaPublicar, 50);
    } catch (e) {
      log("ERRO: " + e.message);
      toast(e.status === 401 ? "O token não vale mais. Desconecte e cole um novo." : "Falha ao publicar: " + e.message, true);
    } finally { btns.forEach((b) => (b.disabled = false)); }
  }

  // ---------- eventos gerais ----------
  $$(".menu nav button").forEach((b) => (b.onclick = () => ir(b.dataset.aba)));
  $("#btnPublicar").onclick = () => (gh() ? publicar() : ir("publicar"));
  $(".modal-fundo").onclick = fecharModal;
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#modal").hidden) fecharModal(); });
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-acao]");
    if (!el || !el.closest("#listaProdutos")) return;
    if (el.tagName === "INPUT") return;
    acaoProduto(el.dataset.acao, el.closest("tr").dataset.id, el);
  });
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches && el.matches("#listaProdutos input[data-acao]")) acaoProduto(el.dataset.acao, el.closest("tr").dataset.id, el);
  });
  window.addEventListener("beforeunload", (e) => { if (est.alterado && gh()) { e.preventDefault(); e.returnValue = ""; } });

  // ---------- autoteste (admin.html?selftest) ----------
  function autoteste() {
    const res = [];
    const ok = (nome, cond) => res.push((cond ? "OK   " : "FALHA ") + nome);
    const ex = C.normalizarDados(JSON.parse(JSON.stringify(window.LOJA_EXEMPLO)));
    const bat = ex.produtos[0], base = ex.produtos[2], masc = ex.produtos[1];
    ok("num com vírgula", C.num("1.234,56") === 1234.56);
    ok("num com ponto", C.num("39.9") === 39.9);
    ok("num vazio", C.num("") === null);
    ok("whats com DDD", C.whatsNumero("(11) 91234-5678") === "5511912345678");
    ok("preço promo", C.precoFinal(bat) === 29.9 && C.emPromo(bat));
    ok("preço variação própria", C.precoFinal(base, base.variacoes[2]) === 74.9);
    ok("faixa de preço", C.faixaPreco(base)[0] === 69.9 && C.faixaPreco(base)[1] === 74.9);
    ok("estoque soma variações", C.estoqueDe(bat) === 8);
    ok("variação esgotada", C.esgotado(bat, bat.variacoes[1]) && !C.esgotado(bat, bat.variacoes[0]));
    ok("sem controle de estoque", C.estoqueDe(base) === null && !C.esgotado(base));
    const itens = [{ nome: bat.nome, variacao: "Cor: Vinho", preco: 29.9, qtd: 2, codigo: "BAT001" }, { nome: masc.nome, preco: 49.9, qtd: 1 }];
    let t = C.calcularPedido(ex, itens, { tipoEntrega: "entrega" });
    ok("subtotal", Math.abs(t.subtotal - 109.7) < 1e-9);
    ok("taxa de entrega", t.entrega === 8 && Math.abs(t.total - 117.7) < 1e-9);
    t = C.calcularPedido(ex, itens, { tipoEntrega: "entrega", cupom: "bemvinda10" });
    ok("cupom 10%", Math.abs(t.desconto - 10.97) < 1e-9 && Math.abs(t.total - 106.73) < 1e-9);
    t = C.calcularPedido(ex, [{ nome: "x", preco: 20, qtd: 1 }], { cupom: "BEMVINDA10" });
    ok("cupom abaixo do mínimo", !t.cupom && t.erroCupom.includes("a partir"));
    t = C.calcularPedido(ex, [{ nome: "x", preco: 200, qtd: 1 }], { tipoEntrega: "entrega" });
    ok("entrega grátis acima do valor", t.entrega === 0);
    t = C.calcularPedido(ex, itens, { tipoEntrega: "retirada", cupom: "NAOEXISTE" });
    ok("cupom inválido", t.erroCupom === "Cupom inválido" && t.entrega === 0);
    const msg = C.mensagemPedido(ex, itens, { nome: "Ana", tipoEntrega: "entrega", endereco: "Rua A, 1", pagamento: "Pix" }, C.calcularPedido(ex, itens, { tipoEntrega: "entrega" }));
    ok("mensagem WhatsApp", msg.includes("2x Batom Matte Longa Duração (Cor: Vinho) [BAT001]") && msg.includes("Entregar em: Rua A, 1") && msg.includes("*Total: R$"));
    est.dados = ex;
    const r = importarCsv('codigo;nome;preco;categoria;estoque;variacoes\r\nBAT001;Batom Novo Nome;"45,00";Lábios;;Rosa|Vinho\r\nNOVO1;Produto Novo;12,5;Acessórios;3;\r\n');
    ok("CSV atualiza e cria", r.novos === 1 && r.atualizados === 1);
    const b2 = est.dados.produtos.find((p) => p.codigo === "BAT001");
    ok("CSV mantém variação existente", b2.nome === "Batom Novo Nome" && b2.preco === 45 && b2.variacoes.length === 2 && b2.variacoes[1].id === "v3");
    ok("CSV cria categoria", est.dados.categorias.some((c) => c.nome === "Acessórios"));
    ok("CSV com vírgula", lerCsv('a,b\n1,"x, y"\n')[1][1] === "x, y");
    ok("CSV ida e volta", lerCsv(paraCsv([["a;b", 'c"d']]))[0][1] === 'c"d');
    const ex2 = C.normalizarDados(JSON.parse(JSON.stringify(window.LOJA_EXEMPLO))); ex2.config.entregaACombinar = true;
    const t2 = C.calcularPedido(ex2, [{ nome: "x", preco: 50, qtd: 1 }], { tipoEntrega: "entrega" });
    ok("entrega a combinar", t2.aCombinar && t2.entrega === 0 && t2.total === 50);
    const m2 = C.mensagemPedido(ex2, [{ nome: "x", preco: 50, qtd: 1 }], { nome: "Bia", cpf: "123.456.789-00", tipoEntrega: "entrega", endereco: "Rua B" }, t2);
    ok("mensagem com CPF e entrega a combinar", m2.includes("CPF: 123.456.789-00") && m2.includes("Entrega: a combinar"));
    const ex3 = C.normalizarDados({ config: { banner: "img/b.jpg" }, produtos: [] });
    ok("banner antigo vira capa", ex3.config.capas.length === 1 && ex3.config.capas[0].img === "img/b.jpg" && ex3.config.intervaloCapa === 15);
    const ref = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    ok("CRC do Pix (exemplo do Banco Central)", C.crc16(ref) === "1D3D");
    const px = C.codigoPix({ chavePix: "(31) 99260-0367", tipoChavePix: "telefone", pixNome: "Make Up 10", pixCidade: "Belo Horizonte" }, 61.82, "PEDABC123");
    ok("Pix com telefone e valor", px.includes("0014br.gov.bcb.pix0114+5531992600367") && px.includes("540561.82") && px.includes("5910MAKE UP 10") && px.includes("6014BELO HORIZONTE") && px.includes("62130509PEDABC123") && C.crc16(px.slice(0, -4)) === px.slice(-4));
    ok("domínio normalizado", C.dominioValido("https://www.MakeUpMais.com.br/") === "makeupmais.com.br" && C.dominioValido("loja") === "" && C.dominioValido("x.github.io") === "");
    {
      const cfgE = Object.assign({}, window.LOJA_EXEMPLO.config, { envioAtivo: true, envioUrl: "https://x.workers.dev", envioGratisAcima: 300, envioPrazoExtra: 1 });
      const dE = { config: cfgE, cupons: [] };
      const itE = [{ p: { id: "a", peso: 0.05 }, pid: "a", preco: 40, qtd: 2 }, { p: { id: "b" }, pid: "b", preco: 10, qtd: 1 }];
      const semF = C.calcularPedido(dE, itE, { tipoEntrega: "envio" });
      const comF = C.calcularPedido(dE, itE, { tipoEntrega: "envio", frete: { id: 1, nome: "PAC", empresa: "Correios", preco: 23.5, prazo: 6 } });
      ok("frete soma no total", semF.semFrete && semF.total === 90 && !comF.semFrete && Math.abs(comF.total - 113.5) < 1e-9);
      const pf = C.produtosFrete(itE, cfgE);
      ok("medidas do frete", pf[0].peso === 0.05 && pf[1].peso === 0.2 && pf[1].altura === 5 && pf[0].qtd === 2 && pf[0].valor === 40);
      const gr = C.calcularPedido(dE, [{ p: { id: "a" }, pid: "a", preco: 400, qtd: 1 }], { tipoEntrega: "envio", frete: { id: 1, preco: 30 } });
      ok("frete grátis acima do valor", gr.freteGratis && gr.total === 400);
      const msgE = C.mensagemPedido(dE, [{ nome: "Batom", preco: 40, qtd: 2 }], { nome: "Ana", tipoEntrega: "envio", frete: { id: 1, nome: "PAC", empresa: "Correios", preco: 23.5, prazo: 6 }, endereco: "Rua A, 10", cidade: "Sé, São Paulo/SP", cep: "01001000" }, comF);
      ok("mensagem com frete", msgE.includes("Frete: Correios PAC - R$") && msgE.includes("até 7 dias úteis") && msgE.includes("São Paulo/SP - CEP 01001-000"));
      ok("envio só ativa com endereço https", C.envioAtivo(cfgE) && !C.envioAtivo(Object.assign({}, cfgE, { envioUrl: "http://x" })));
    }
    ok("Pix CPF só dígitos", C.chavePix("123.456.789-09", "cpf") === "12345678909" && C.validarChavePix("123", "cpf") !== "");
    ok("Pix sem chave não gera", C.codigoPix({ chavePix: "", tipoChavePix: "cpf" }, 10) === "" && !C.pixAtivo({ chavePix: "x@y.com", tipoChavePix: "" }));
    try { const q = qrcode(0, "M"); q.addData(px); q.make(); ok("QR Code gerado", q.getModuleCount() >= 21); } catch (e) { ok("QR Code gerado", false); }
    if (window.LOJA_IMPORTADA) { const ic = window.LOJA_IMPORTADA.config; ok("Pix da loja (CNPJ) válido e ativo", ic.tipoChavePix === "cnpj" && C.validarChavePix(ic.chavePix, "cnpj") === "" && C.pixAtivo(ic) && C.codigoPix(ic, 10, "T").includes("59646099000146")); }
    if (window.LOJA_IMPORTADA) { const im = C.normalizarDados(JSON.parse(JSON.stringify(window.LOJA_IMPORTADA))); ok("dados importados carregam", im.produtos.length > 500 && im.config.whatsapp === "31992600367" && im.produtos.every((p) => p.nome && C.num(p.preco) !== null)); }
    const falhas = res.filter((x) => x.startsWith("FALHA")).length;
    document.body.innerHTML = `<pre id="resultado">${esc(res.join("\n"))}\n\n${res.length - falhas}/${res.length} testes OK</pre>`;
    document.title = falhas ? "FALHOU" : "PASSOU";
  }

  iniciar();
})();
