// Catálogo público
(function () {
  const C = window.Comum;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const PREVIA = params.has("previa");

  let dados = null;
  let pendentes = {};   // imagens ainda não publicadas (só na prévia)
  let baseRemota = "";
  let catAtual = "";
  let busca = "";
  let carrinho = [];
  let cupomAplicado = "";
  const cliente = { nome: "", telefone: "", cpf: "", tipoEntrega: "", endereco: "", pagamento: "", troco: "", obs: "" };

  const img = (p) => (!p ? "" : pendentes[p] || (baseRemota && !/^(https?:|data:)/.test(p) ? baseRemota + p : p));
  const bg = (p) => (p ? `background-image:url('${img(p).replace(/'/g, "%27")}')` : "");
  const inicial = (s) => C.esc(String(s || "?").trim().charAt(0).toUpperCase());
  const chaveCarrinho = () => "sacola_" + location.pathname;

  // ---------- carregar ----------
  async function lerRascunho() {
    return new Promise((res) => {
      const r = indexedDB.open("lojaAdmin", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onerror = () => res(null);
      r.onsuccess = () => {
        try {
          const tx = r.result.transaction("kv", "readonly").objectStore("kv").get("rascunho");
          tx.onsuccess = () => res(tx.result || null);
          tx.onerror = () => res(null);
        } catch (e) { res(null); }
      };
    });
  }

  async function carregar() {
    if (PREVIA) {
      const r = await lerRascunho();
      if (r && r.dados) {
        dados = r.dados; pendentes = r.pendentes || {}; baseRemota = r.baseRemota || "";
        document.body.insertAdjacentHTML("beforeend", '<div class="previa">Prévia: alterações ainda não publicadas</div>');
      }
    }
    if (!dados && !params.has("demo")) {
      try {
        const resp = await fetch("dados/loja.json?v=" + Date.now(), { cache: "no-store" });
        if (resp.ok) dados = await resp.json();
      } catch (e) { /* aberto direto do disco */ }
    }
    if (!dados) dados = JSON.parse(JSON.stringify(window.LOJA_EXEMPLO));
    dados = C.normalizarDados(dados);
    try { carrinho = JSON.parse(localStorage.getItem(chaveCarrinho()) || "[]"); } catch (e) { carrinho = []; }
    carrinho = carrinho.filter((i) => produto(i.pid));
    aplicarConfig();
    render();
    abrirPeloHash();
  }

  const produto = (id) => dados.produtos.find((p) => p.id === id && p.ativo !== false);
  const visiveis = () => dados.produtos.filter((p) => p.ativo !== false && !(dados.config.ocultarEsgotados && C.esgotado(p)));
  const categoriasAtivas = () => dados.categorias.filter((c) => c.ativa !== false && visiveis().some((p) => p.categoriaId === c.id));

  function aplicarConfig() {
    const c = dados.config;
    document.title = c.nome || "Loja";
    document.documentElement.style.setProperty("--cor", c.corPrincipal || "#b0306e");
    document.documentElement.style.setProperty("--cor-suave", suavizar(c.corPrincipal || "#b0306e"));
    document.documentElement.style.setProperty("--cor-2", c.corSecundaria || c.corPrincipal || "#b0306e");
    document.querySelector('meta[name="theme-color"]').content = c.corPrincipal || "#b0306e";
    if (c.descricao) document.querySelector('meta[name="description"]').content = c.descricao;
    $("#nomeLoja").textContent = c.nome || "Loja";
    $("#slogan").textContent = c.slogan || "";
    const lg = $("#logo");
    if (c.logo) { lg.style.cssText = bg(c.logo); lg.textContent = ""; } else lg.textContent = (c.nome || "L").charAt(0).toUpperCase();
    if (c.logo) {
      let l = document.querySelector('link[rel="icon"]');
      if (!l) { l = document.createElement("link"); l.rel = "icon"; document.head.appendChild(l); }
      l.href = img(c.logo);
    }
    const av = $("#aviso"); av.hidden = !c.avisoTopo; av.textContent = c.avisoTopo || "";
    montarCapa(c);
    const fc = $("#fechada"); fc.hidden = !c.lojaFechada; fc.textContent = c.mensagemFechada || "Loja fechada no momento.";
    $("#descricao").textContent = c.descricao || "";
    const w = C.whatsNumero(c.whatsapp);
    const insta = limparRede(c.instagram, /^https?:\/\/(www\.)?instagram\.com\//);
    const tiktok = limparRede(c.tiktok, /^https?:\/\/(www\.)?tiktok\.com\//);
    $("#rodape").innerHTML = [
      `<p><b>${C.esc(c.nome)}</b></p>`,
      c.endereco ? `<p>${C.esc(c.endereco)}</p>` : "",
      c.horario ? `<p>${C.esc(c.horario)}</p>` : "",
      `<p>${[w ? `<a href="https://wa.me/${w}" target="_blank" rel="noopener">WhatsApp</a>` : "", insta ? `<a href="https://instagram.com/${C.esc(insta)}" target="_blank" rel="noopener">Instagram</a>` : "", tiktok ? `<a href="https://www.tiktok.com/@${C.esc(tiktok)}" target="_blank" rel="noopener">TikTok</a>` : "", c.email ? `<a href="mailto:${C.esc(c.email)}">E-mail</a>` : ""].filter(Boolean).join(" · ")}</p>`,
      c.razaoSocial || c.cnpj ? `<p style="font-size:12px;opacity:.8">${C.esc([c.razaoSocial, c.cnpj ? "CNPJ " + c.cnpj : ""].filter(Boolean).join(" · "))}</p>` : ""
    ].join("");
    const wf = $("#whatsFlutuante"); wf.hidden = !w; if (w) wf.href = "https://wa.me/" + w;
    $("#btnSobre").hidden = !c.sobre;
    $("#tituloDestaques").textContent = c.tituloDestaques || "Destaques";
  }
  const limparRede = (v, prefixo) => String(v || "").trim().replace(prefixo, "").replace(/[/?].*$/, "").replace(/^@/, "");

  function abrirSobre() {
    const c = dados.config;
    const w = C.whatsNumero(c.whatsapp);
    const linhas = [
      c.endereco && ["Endereço", C.esc(c.endereco)],
      c.horario && ["Horário", C.esc(c.horario)],
      w && ["WhatsApp", `<a href="https://wa.me/${w}" target="_blank" rel="noopener">${C.esc(c.whatsapp)}</a>`],
      c.telefone && ["Telefone", C.esc(c.telefone)],
      c.email && ["E-mail", `<a href="mailto:${C.esc(c.email)}">${C.esc(c.email)}</a>`],
      c.regioesEntrega && ["Entrega", C.esc(c.regioesEntrega)],
      (c.pagamentos || []).length && ["Pagamento", C.esc(c.pagamentos.join(", "))],
      c.cnpj && ["CNPJ", C.esc(c.cnpj) + (c.razaoSocial ? " · " + C.esc(c.razaoSocial) : "")]
    ].filter(Boolean);
    $("#sobre").innerHTML = `<h3>Sobre ${C.esc(c.nome)}</h3>${c.sobre ? `<div class="texto">${C.esc(c.sobre)}</div>` : ""}
      <dl>${linhas.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
    abrir("#modalSobre");
  }

  async function compartilharLoja() {
    const url = location.href.split("#")[0].replace(/\?previa$/, "");
    if (navigator.share) { try { await navigator.share({ title: dados.config.nome, text: dados.config.slogan || dados.config.nome, url }); } catch (e) { /* cancelado */ } return; }
    try { await navigator.clipboard.writeText(url); toast("Link da loja copiado"); } catch (e) { prompt("Copie o link da loja:", url); }
  }

  // ---------- capa com fotos que alternam ----------
  let capaAtual = 0, capaTimer = null, capaQtd = 0, capaMs = 15000;
  function montarCapa(c) {
    const capas = (c.capas || []).filter((x) => x && x.img);
    const bn = $("#banner");
    capaQtd = capas.length;
    bn.hidden = !capaQtd;
    if (!capaQtd) return;
    capaMs = Math.max(3, C.num(c.intervaloCapa) || 15) * 1000;
    bn.innerHTML = capas.map((x, i) => `<button class="slide${i === 0 ? " ativo" : ""}" style="${bg(x.img)}" data-capalink="${C.esc(x.link || "")}" aria-label="Capa ${i + 1}"></button>`).join("")
      + (capaQtd > 1 ? `<button class="seta ant" data-capamover="-1" aria-label="Anterior">‹</button><button class="seta prox" data-capamover="1" aria-label="Próxima">›</button>
         <div class="pontos">${capas.map((_, i) => `<button class="${i === 0 ? "ativo" : ""}" data-capair="${i}" aria-label="Ir para capa ${i + 1}"></button>`).join("")}</div>` : "");
    capaAtual = 0;
    // deslizar com o dedo no celular
    let x0 = null;
    bn.ontouchstart = (e) => { x0 = e.touches[0].clientX; };
    bn.ontouchend = (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) irCapa(capaAtual + (dx < 0 ? 1 : -1)); x0 = null; };
    reiniciarTimer();
  }
  function irCapa(i) {
    if (capaQtd < 2) return;
    capaAtual = (i + capaQtd) % capaQtd;
    document.querySelectorAll("#banner .slide").forEach((s, k) => s.classList.toggle("ativo", k === capaAtual));
    document.querySelectorAll("#banner .pontos button").forEach((s, k) => s.classList.toggle("ativo", k === capaAtual));
    reiniciarTimer();
  }
  function reiniciarTimer() {
    clearInterval(capaTimer);
    if (capaQtd > 1) capaTimer = setInterval(() => { if (!document.hidden) irCapa(capaAtual + 1); }, capaMs);
  }
  function clicarCapa(link) {
    if (!link) return;
    const [tipo, id] = [link.slice(0, 1), link.slice(2)];
    if (tipo === "p") abrirProduto(id);
    if (tipo === "c") { catAtual = id; busca = ""; $("#busca").value = ""; render(); $("#categorias").scrollIntoView({ behavior: "smooth" }); }
  }

  function suavizar(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return "#fbeaf2";
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const mix = (x) => Math.round(x + (255 - x) * 0.9);
    return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
  }

  // ---------- listagem ----------
  function card(p) {
    const [min, max] = C.faixaPreco(p);
    const esg = C.esgotado(p);
    const promo = C.emPromo(p) && !C.variacoesAtivas(p).length;
    const preco = min !== max ? `a partir de ${C.dinheiro(min)}` : `${promo ? `<s>${C.dinheiro(C.precoBase(p))}</s>` : ""}${C.dinheiro(min)}`;
    const selo = esg ? '<span class="selo cinza">Esgotado</span>' : promo ? `<span class="selo">-${Math.round((1 - C.precoFinal(p) / C.precoBase(p)) * 100)}%</span>` : "";
    return `<button class="card${esg ? " esgotado-card" : ""}" data-p="${C.esc(p.id)}">
      <div class="foto">${p.imagens[0] ? `<img loading="lazy" decoding="async" alt="" src="${C.esc(img(p.imagens[0]))}">` : inicial(p.nome)}${selo}</div>
      <div class="card-info"><span class="card-nome">${C.esc(p.nome)}</span><span class="preco">${preco}</span></div></button>`;
  }

  const POR_PAGINA = 40;
  let listaAtual = [], mostrando = 0;
  function verMais() {
    const antes = mostrando;
    mostrando += POR_PAGINA;
    $("#grade").insertAdjacentHTML("beforeend", listaAtual.slice(antes, mostrando).map(card).join(""));
    $("#verMais").hidden = listaAtual.length <= mostrando;
  }

  function render() {
    const cats = categoriasAtivas();
    if (catAtual && !cats.some((c) => c.id === catAtual)) catAtual = "";
    $("#categorias").innerHTML = cats.length
      ? [`<button class="chip${!catAtual ? " ativo" : ""}" data-cat="">Todos</button>`]
          .concat(cats.map((c) => `<button class="chip${catAtual === c.id ? " ativo" : ""}" data-cat="${C.esc(c.id)}">${C.esc(c.nome)}</button>`)).join("")
      : "";
    const termo = C.normalizar(busca);
    let lista = visiveis();
    const destaques = !termo && !catAtual ? lista.filter((p) => p.destaque) : [];
    $("#destaques").hidden = !destaques.length;
    $("#gradeDestaques").innerHTML = destaques.map(card).join("");
    if (catAtual) lista = lista.filter((p) => p.categoriaId === catAtual);
    if (termo) lista = lista.filter((p) => C.normalizar([p.nome, p.descricao, p.marca, p.codigo, (p.variacoes || []).map((v) => v.nome).join(" ")].join(" ")).includes(termo));
    lista.sort((a, b) => (C.esgotado(a) - C.esgotado(b)));
    $("#tituloLista").textContent = termo ? `Resultados para "${busca}"` : catAtual ? (dados.categorias.find((c) => c.id === catAtual) || {}).nome : "Todos os produtos";
    listaAtual = lista; mostrando = POR_PAGINA;
    $("#grade").innerHTML = lista.slice(0, mostrando).map(card).join("");
    $("#verMais").hidden = lista.length <= mostrando;
    $("#vazio").hidden = lista.length > 0;
    atualizarBadge();
  }

  // ---------- produto ----------
  let det = { p: null, v: null, qtd: 1, foto: 0 };
  function abrirProduto(id) {
    const p = produto(id);
    if (!p) return;
    const vs = C.variacoesAtivas(p);
    det = { p, v: vs.length === 1 && !C.esgotado(p, vs[0]) ? vs[0] : null, qtd: 1, foto: 0 };
    renderDetalhe();
    abrir("#modalProduto");
    history.replaceState(null, "", "#p=" + encodeURIComponent(id));
  }

  function renderDetalhe() {
    const { p, v, qtd, foto } = det;
    const vs = C.variacoesAtivas(p);
    const promo = C.emPromo(p, v);
    const preco = vs.length && !v && C.faixaPreco(p)[0] !== C.faixaPreco(p)[1]
      ? `a partir de ${C.dinheiro(C.faixaPreco(p)[0])}`
      : `${promo ? `<s>${C.dinheiro(C.precoBase(p, v))}</s>` : ""}${C.dinheiro(C.precoFinal(p, v))}`;
    const est = C.estoqueDe(p, v);
    const esg = vs.length ? (v ? C.esgotado(p, v) : C.esgotado(p)) : C.esgotado(p);
    const precisaVar = vs.length && !v;
    const imgs = p.imagens;
    $("#detalhe").innerHTML = `<div class="det">
      <div class="galeria">
        <div class="principal" style="${bg(imgs[foto])}">${imgs[foto] ? "" : inicial(p.nome)}</div>
        ${imgs.length > 1 ? `<div class="miniaturas">${imgs.map((im, i) => `<button class="${i === foto ? "ativo" : ""}" data-foto="${i}" style="${bg(im)}" aria-label="Foto ${i + 1}"></button>`).join("")}</div>` : ""}
      </div>
      <div>
        <h3>${C.esc(p.nome)}</h3>
        ${p.marca || p.codigo ? `<div class="cod">${C.esc([p.marca, p.codigo ? "Cód. " + p.codigo : ""].filter(Boolean).join(" · "))}</div>` : ""}
        <div class="preco" style="margin-top:8px">${preco}</div>
        ${p.descricao ? `<div class="desc">${C.esc(p.descricao)}</div>` : ""}
        ${vs.length ? `<div class="rotulo">${C.esc(p.variacaoNome || "Opção")}${v ? ": " + C.esc(v.nome) : ""}</div>
          <div class="opcoes">${vs.map((x) => `<button class="opcao${v && v.id === x.id ? " ativo" : ""}" data-v="${C.esc(x.id)}" ${C.esgotado(p, x) ? "disabled" : ""}>${C.esc(x.nome)}${C.num(x.preco) !== null && C.num(x.preco) !== C.precoFinal(p) ? " · " + C.dinheiro(x.preco) : ""}</button>`).join("")}</div>` : ""}
        ${dados.config.mostrarEstoque && est !== null && !esg && !precisaVar ? `<div class="estoque">${est} disponível${est > 1 ? "is" : ""}</div>` : ""}
        <div class="acoes">
          <div class="qtd"><button data-q="-1" aria-label="Menos">−</button><span>${qtd}</span><button data-q="1" aria-label="Mais">+</button></div>
          <button class="btn" id="add" ${esg || precisaVar ? "disabled" : ""}>${esg ? "Esgotado" : precisaVar ? "Escolha " + C.esc((p.variacaoNome || "uma opção").toLowerCase()) : "Adicionar · " + C.dinheiro(C.precoFinal(p, v) * qtd)}</button>
        </div>
        <div class="acoes"><button class="link" id="compartilhar">Compartilhar produto</button></div>
      </div></div>`;
  }

  function adicionar() {
    const { p, v, qtd } = det;
    const chave = p.id + "|" + (v ? v.id : "");
    const est = C.estoqueDe(p, v);
    const it = carrinho.find((i) => i.chave === chave);
    const atual = it ? it.qtd : 0;
    if (est !== null && atual + qtd > est) return toast(`Só temos ${est} em estoque`);
    if (it) it.qtd += qtd; else carrinho.push({ chave, pid: p.id, vid: v ? v.id : "", qtd });
    salvarCarrinho();
    fechar("#modalProduto");
    toast("Adicionado à sacola");
  }

  async function compartilhar() {
    const url = location.href.split("#")[0] + "#p=" + encodeURIComponent(det.p.id);
    const texto = `${det.p.nome} - ${C.dinheiro(C.precoFinal(det.p, det.v))}`;
    if (navigator.share) { try { await navigator.share({ title: det.p.nome, text: texto, url }); } catch (e) { /* cancelado */ } return; }
    try { await navigator.clipboard.writeText(url); toast("Link copiado"); } catch (e) { prompt("Copie o link:", url); }
  }

  // ---------- sacola ----------
  function itensCarrinho() {
    return carrinho.map((i) => {
      const p = produto(i.pid);
      if (!p) return null;
      const v = i.vid ? (p.variacoes || []).find((x) => x.id === i.vid) : null;
      if (i.vid && !v) return null;
      return { ...i, p, v, nome: p.nome, codigo: p.codigo, variacao: v ? `${p.variacaoNome || "Opção"}: ${v.nome}` : "", preco: C.precoFinal(p, v) };
    }).filter(Boolean);
  }
  function salvarCarrinho() { localStorage.setItem(chaveCarrinho(), JSON.stringify(carrinho)); atualizarBadge(); }
  function atualizarBadge() {
    const n = carrinho.reduce((s, i) => s + i.qtd, 0);
    $("#qtdCarrinho").hidden = !n; $("#qtdCarrinho").textContent = n;
  }

  function renderCarrinho() {
    const cfg = dados.config;
    const itens = itensCarrinho();
    if (!itens.length) {
      $("#carrinho").innerHTML = '<p class="vazio">Sua sacola está vazia.</p><button class="btn largo claro" data-fechar>Ver produtos</button>';
      return;
    }
    if (!cliente.tipoEntrega) cliente.tipoEntrega = cfg.retirada && !cfg.entrega ? "retirada" : cfg.entrega && !cfg.retirada ? "entrega" : "";
    const t = C.calcularPedido(dados, itens, { cupom: cupomAplicado, tipoEntrega: cliente.tipoEntrega });
    const pags = (cfg.pagamentos || []).filter(Boolean);
    const temCupons = (dados.cupons || []).some((c) => c.ativo !== false);
    $("#carrinho").innerHTML = `
      ${itens.map((i) => `<div class="item">
        <div class="mini" style="${bg(i.p.imagens[0])}">${i.p.imagens[0] ? "" : inicial(i.nome)}</div>
        <div><div>${C.esc(i.nome)}</div>${i.variacao ? `<small>${C.esc(i.variacao)}</small>` : ""}<small>${C.dinheiro(i.preco)} cada</small></div>
        <div style="text-align:right"><b>${C.dinheiro(i.preco * i.qtd)}</b><br>
          <div class="qtd" style="margin-top:4px"><button data-cq="-1" data-k="${C.esc(i.chave)}">−</button><span>${i.qtd}</span><button data-cq="1" data-k="${C.esc(i.chave)}">+</button></div></div>
      </div>`).join("")}
      <div class="form">
        ${temCupons ? `<label for="cupom">Cupom de desconto</label>
        <div class="linha-cupom"><input id="cupom" value="${C.esc(cupomAplicado)}" placeholder="Código"><button class="btn claro" id="aplicarCupom">Aplicar</button></div>
        ${cupomAplicado ? (t.erroCupom ? `<div class="erro">${C.esc(t.erroCupom)}</div>` : `<div class="ok">Cupom ${C.esc(t.cupom.codigo)} aplicado</div>`) : ""}` : ""}
      </div>
      <div class="totais">
        <div><span>Subtotal</span><span>${C.dinheiro(t.subtotal)}</span></div>
        ${t.desconto > 0 ? `<div><span>Desconto</span><span>-${C.dinheiro(t.desconto)}</span></div>` : ""}
        ${cliente.tipoEntrega === "entrega" ? `<div><span>Entrega</span><span>${t.aCombinar ? "A combinar" : t.entrega > 0 ? C.dinheiro(t.entrega) : "Grátis"}</span></div>` : ""}
        <div class="total"><span>Total</span><span>${C.dinheiro(t.total)}</span></div>
        ${cfg.entrega && C.num(cfg.entregaGratisAcima) && cliente.tipoEntrega === "entrega" && t.entrega > 0 ? `<small style="color:var(--muted)">Entrega grátis a partir de ${C.dinheiro(cfg.entregaGratisAcima)}</small>` : ""}
      </div>
      <div class="form" id="dadosCliente">
        <label for="nome">Seu nome *</label><input id="nome" value="${C.esc(cliente.nome)}" autocomplete="name">
        ${cfg.pedirTelefone ? `<label for="telefone">Telefone / WhatsApp</label><input id="telefone" type="tel" value="${C.esc(cliente.telefone)}" autocomplete="tel">` : ""}
        ${cfg.pedirCpf ? `<label for="cpf">CPF *</label><input id="cpf" inputmode="numeric" value="${C.esc(cliente.cpf)}" placeholder="000.000.000-00">` : ""}
        ${cfg.retirada && cfg.entrega ? `<label>Como quer receber? *</label><div class="seg">
          <button class="opcao${cliente.tipoEntrega === "retirada" ? " ativo" : ""}" data-te="retirada">Retirar na loja</button>
          <button class="opcao${cliente.tipoEntrega === "entrega" ? " ativo" : ""}" data-te="entrega">Entrega${cfg.entregaACombinar ? " · a combinar" : C.num(cfg.taxaEntrega) ? " · " + C.dinheiro(cfg.taxaEntrega) : ""}</button></div>` : ""}
        ${cliente.tipoEntrega === "entrega" ? `<label for="endereco">Endereço de entrega *</label><textarea id="endereco" rows="2" placeholder="Rua, número, bairro, complemento">${C.esc(cliente.endereco)}</textarea>${cfg.regioesEntrega ? `<small style="color:var(--muted)">${C.esc(cfg.regioesEntrega)}</small>` : ""}` : ""}
        ${cliente.tipoEntrega === "retirada" && cfg.endereco ? `<small style="color:var(--muted);display:block;margin-top:6px">Retirada em: ${C.esc(cfg.endereco)}</small>` : ""}
        ${pags.length ? `<label for="pagamento">Forma de pagamento *</label><select id="pagamento"><option value="">Selecione…</option>${pags.map((p) => `<option ${cliente.pagamento === p ? "selected" : ""}>${C.esc(p)}</option>`).join("")}</select>` : ""}
        ${/dinheiro/i.test(cliente.pagamento) ? `<label for="troco">Troco para quanto?</label><input id="troco" value="${C.esc(cliente.troco)}" placeholder="Ex.: 100,00">` : ""}
        ${/pix/i.test(cliente.pagamento) ? blocoPix(t) : ""}
        <label for="obs">Observação</label><textarea id="obs" rows="2">${C.esc(cliente.obs)}</textarea>
      </div>
      ${t.abaixoMinimo ? `<div class="erro" style="margin-top:12px">Pedido mínimo de ${C.dinheiro(t.minimo)}</div>` : ""}
      <div id="erroPedido" class="erro"></div>
      <button class="btn largo whats" id="enviar" style="margin-top:14px" ${t.abaixoMinimo ? "disabled" : ""}>Enviar pedido pelo WhatsApp</button>
      <button class="btn largo claro" data-fechar style="margin-top:8px">Continuar comprando</button>`;
  }

  function lerCliente() {
    ["nome", "telefone", "cpf", "endereco", "pagamento", "troco", "obs"].forEach((k) => { const el = document.getElementById(k); if (el) cliente[k] = el.value.trim(); });
  }

  function enviarPedido() {
    lerCliente();
    const cfg = dados.config;
    const itens = itensCarrinho();
    const erro = (m) => { $("#erroPedido").textContent = m; };
    if (!cliente.nome) return erro("Informe seu nome.");
    if (cfg.pedirCpf && C.digitos(cliente.cpf).length !== 11) return erro("Informe um CPF válido (11 dígitos).");
    if ((cfg.retirada || cfg.entrega) && !cliente.tipoEntrega) return erro("Escolha retirada ou entrega.");
    if (cliente.tipoEntrega === "entrega" && !cliente.endereco) return erro("Informe o endereço de entrega.");
    if ((cfg.pagamentos || []).length && !cliente.pagamento) return erro("Escolha a forma de pagamento.");
    const t = C.calcularPedido(dados, itens, { cupom: cupomAplicado, tipoEntrega: cliente.tipoEntrega });
    if (t.abaixoMinimo) return erro("Pedido mínimo de " + C.dinheiro(t.minimo));
    const numero = C.whatsNumero(cfg.whatsapp);
    if (!numero) return erro("A loja ainda não configurou o WhatsApp.");
    cliente.codigo = codigoPedido();
    const msg = C.mensagemPedido(dados, itens, cliente, t);
    window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(msg), "_blank");
    const pix = /pix/i.test(cliente.pagamento) ? blocoPix(t) : "";
    carrinho = []; cupomAplicado = ""; salvarCarrinho();
    $("#carrinho").innerHTML = `<p style="margin:24px 0 6px">${C.esc(cfg.mensagemFinal || "Pedido enviado!")}</p>
      <p style="color:var(--muted);font-size:13px;margin:0 0 12px">Pedido nº <b>${C.esc(cliente.codigo)}</b></p>
      ${pix}
      <p style="color:var(--muted);font-size:13px">Se o WhatsApp não abriu, <a href="https://wa.me/${numero}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">clique aqui</a>.</p>
      <button class="btn largo claro" data-fechar>Voltar à loja</button>`;
    cliente.codigo = ""; codigoAtual = "";
  }

  // ---------- Pix com QR Code ----------
  let codigoAtual = "";
  function codigoPedido() {
    if (!codigoAtual) codigoAtual = (Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 4)).toUpperCase();
    return codigoAtual;
  }
  function blocoPix(t) {
    const cfg = dados.config;
    if (!C.pixAtivo(cfg)) return cfg.chavePix ? `<div class="pix">Chave Pix: <b>${C.esc(cfg.chavePix)}</b></div>` : "";
    const codigo = C.codigoPix(cfg, t.total, "PED" + codigoPedido());
    let svg = "";
    try {
      const q = qrcode(0, "M");
      q.addData(codigo);
      q.make();
      svg = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR Code Pix" });
    } catch (e) { svg = ""; }
    return `<div class="pix-box">
      <div class="pix-titulo">Pague com Pix: <b>${C.dinheiro(t.total)}</b></div>
      ${svg ? `<div class="pix-qr">${svg}</div>` : ""}
      <small>Abra o app do seu banco, escolha <b>Pix → Ler QR Code</b> ou use o <b>Pix copia e cola</b>:</small>
      <textarea class="pix-codigo" readonly rows="3" id="pixCodigo">${C.esc(codigo)}</textarea>
      <button class="btn largo" data-copiarpix>Copiar código Pix</button>
      ${t.aCombinar ? '<small class="pix-obs">Valor sem a entrega, que será combinada pelo WhatsApp.</small>' : ""}
      <small class="pix-obs">Depois de pagar, envie o comprovante no WhatsApp.</small>
    </div>`;
  }
  async function copiarPix() {
    const el = document.getElementById("pixCodigo");
    if (!el) return;
    try { await navigator.clipboard.writeText(el.value); }
    catch (e) { el.select(); document.execCommand("copy"); }
    toast("Código Pix copiado");
  }

  // ---------- modais ----------
  function abrir(sel) { $(sel).hidden = false; document.body.style.overflow = "hidden"; }
  function fechar(sel) {
    $(sel).hidden = true;
    if ([...document.querySelectorAll(".modal")].every((m) => m.hidden)) document.body.style.overflow = "";
    if (sel === "#modalProduto" && location.hash.startsWith("#p=")) history.replaceState(null, "", location.pathname + location.search);
  }
  function abrirPeloHash() {
    const m = /^#p=(.+)$/.exec(location.hash);
    if (m) abrirProduto(decodeURIComponent(m[1]));
  }
  let tt;
  function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 2200); }

  // ---------- eventos ----------
  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, [data-fechar], a");
    if (!el) return;
    if (el.matches("[data-fechar]")) { fechar("#" + el.closest(".modal").id); return; }
    if (el.id === "marca") { e.preventDefault(); catAtual = ""; busca = ""; $("#busca").value = ""; render(); scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (el.dataset.p) return abrirProduto(el.dataset.p);
    if (el.dataset.capamover) return irCapa(capaAtual + +el.dataset.capamover);
    if (el.dataset.capair !== undefined) return irCapa(+el.dataset.capair);
    if (el.dataset.capalink !== undefined) return clicarCapa(el.dataset.capalink);
    if (el.dataset.cat !== undefined) { catAtual = el.dataset.cat; render(); return; }
    if (el.dataset.foto !== undefined) { det.foto = +el.dataset.foto; renderDetalhe(); return; }
    if (el.dataset.v) { det.v = det.p.variacoes.find((x) => x.id === el.dataset.v); renderDetalhe(); return; }
    if (el.dataset.q) { det.qtd = Math.max(1, det.qtd + +el.dataset.q); renderDetalhe(); return; }
    if (el.id === "add") return adicionar();
    if (el.id === "compartilhar") return compartilhar();
    if (el.id === "abrirCarrinho") { renderCarrinho(); abrir("#modalCarrinho"); return; }
    if (el.id === "btnSobre") return abrirSobre();
    if (el.id === "btnCompartilhar") return compartilharLoja();
    if (el.id === "verMais") return verMais();
    if (el.matches("[data-copiarpix]")) return copiarPix();
    if (el.dataset.cq) {
      lerCliente();
      const it = carrinho.find((i) => i.chave === el.dataset.k);
      if (it) {
        const dentro = itensCarrinho().find((i) => i.chave === it.chave);
        const est = dentro ? C.estoqueDe(dentro.p, dentro.v) : null;
        const nova = it.qtd + +el.dataset.cq;
        if (est !== null && nova > est) toast(`Só temos ${est} em estoque`);
        else { it.qtd = nova; if (it.qtd <= 0) carrinho = carrinho.filter((i) => i !== it); }
        salvarCarrinho(); renderCarrinho();
      }
      return;
    }
    if (el.dataset.te) { lerCliente(); cliente.tipoEntrega = el.dataset.te; renderCarrinho(); return; }
    if (el.id === "aplicarCupom") { lerCliente(); cupomAplicado = $("#cupom").value.trim().toUpperCase(); renderCarrinho(); return; }
    if (el.id === "enviar") return enviarPedido();
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "pagamento") { lerCliente(); renderCarrinho(); }
  });
  $("#busca").addEventListener("input", (e) => { busca = e.target.value.trim(); render(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.querySelectorAll(".modal:not([hidden])").forEach((m) => fechar("#" + m.id));
  });
  window.addEventListener("hashchange", abrirPeloHash);

  carregar();
})();
