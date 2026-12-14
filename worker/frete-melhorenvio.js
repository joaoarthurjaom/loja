// Serviço de cotação de frete do Melhor Envio para a loja (Cloudflare Worker, plano gratuito).
//
// Por que existe: a API do Melhor Envio não aceita chamadas direto do navegador e exige um
// token secreto. Este serviço guarda o token e só faz COTAÇÕES (não compra etiquetas).
//
// Variáveis (Cloudflare → seu Worker → Settings → Variables and Secrets):
//   ME_TOKEN    (Secret)  token do Melhor Envio, criado só com a permissão "shipping-calculate"
//   CEP_ORIGEM  (Text)    CEP de onde saem os pacotes, ex.: 30170131
//   EMAIL       (Text)    e-mail de contato técnico (o Melhor Envio exige no User-Agent)
//   ORIGENS     (Text, opcional) endereços que podem usar o serviço, separados por vírgula,
//                         ex.: https://makeupmais.com.br,https://www.makeupmais.com.br
//   SERVICOS    (Text, opcional)  ids dos serviços a cotar, ex.: 1,2,3,4,17  (vazio = todos)
//   SANDBOX     (Text, opcional)  "1" para usar o ambiente de testes do Melhor Envio

const LIMITE_ITENS = 60;

export default {
  async fetch(req, env) {
    const origem = req.headers.get("Origin") || "";
    const permitidas = String(env.ORIGENS || "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
    const todas = !permitidas.length || permitidas.includes("*");   // ORIGENS vazio = qualquer site
    const liberada = todas || permitidas.includes(origem);
    const cors = {
      "Access-Control-Allow-Origin": todas ? "*" : liberada ? origem : permitidas[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin"
    };
    const responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method === "GET") return responder({ ok: true, servico: "frete Melhor Envio", configurado: !!(env.ME_TOKEN && env.CEP_ORIGEM) });
    if (req.method !== "POST") return responder({ erro: "Método não permitido" }, 405);
    if (!liberada) return responder({ erro: "Endereço não autorizado: " + origem }, 403);
    if (!env.ME_TOKEN || !env.CEP_ORIGEM) return responder({ erro: "Serviço de frete sem ME_TOKEN ou CEP_ORIGEM" }, 500);

    let corpo;
    try { corpo = await req.json(); } catch (e) { return responder({ erro: "JSON inválido" }, 400); }
    const cep = String(corpo.cep || "").replace(/\D/g, "");
    if (cep.length !== 8) return responder({ erro: "CEP inválido" }, 400);
    const itens = Array.isArray(corpo.produtos) ? corpo.produtos.slice(0, LIMITE_ITENS) : [];
    if (!itens.length) return responder({ erro: "Sem produtos" }, 400);

    const n = (v, min, max, padrao) => { const x = Number(v); return Number.isFinite(x) && x >= min && x <= max ? x : padrao; };
    const produtos = itens.map((p, i) => ({
      id: String(p.id || i).slice(0, 40),
      width: n(p.largura, 1, 100, 12),
      height: n(p.altura, 1, 100, 5),
      length: n(p.comprimento, 1, 100, 17),
      weight: n(p.peso, 0.001, 30, 0.2),
      insurance_value: n(p.valor, 0, 10000, 0),
      quantity: Math.round(n(p.qtd, 1, 100, 1))
    }));

    const base = env.SANDBOX === "1" ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br";
    const pedido = { from: { postal_code: String(env.CEP_ORIGEM).replace(/\D/g, "") }, to: { postal_code: cep }, products: produtos, options: { receipt: false, own_hand: false } };
    if (env.SERVICOS) pedido.services = String(env.SERVICOS);

    let r;
    try {
      r = await fetch(base + "/api/v2/me/shipment/calculate", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: "Bearer " + env.ME_TOKEN,
          "User-Agent": "Loja online (" + (env.EMAIL || "sem-email") + ")"
        },
        body: JSON.stringify(pedido)
      });
    } catch (e) { return responder({ erro: "Melhor Envio fora do ar, tente de novo" }, 502); }
    if (r.status === 401) return responder({ erro: "Token do Melhor Envio inválido ou vencido" }, 502);
    if (!r.ok) return responder({ erro: "Melhor Envio respondeu " + r.status }, 502);

    const lista = await r.json().catch(() => []);
    const opcoes = (Array.isArray(lista) ? lista : [])
      .filter((s) => !s.error && (s.custom_price || s.price))
      .map((s) => ({
        id: s.id,
        nome: s.name,
        empresa: (s.company && s.company.name) || "",
        preco: Number(s.custom_price || s.price),
        prazo: Number(s.custom_delivery_time || s.delivery_time) || null
      }))
      .filter((s) => s.preco > 0)
      .sort((a, b) => a.preco - b.preco);
    return responder({ opcoes });
  }
};
