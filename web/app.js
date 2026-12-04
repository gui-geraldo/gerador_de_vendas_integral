// Tela de gestão. Busca /api/painel a cada 3 s e redesenha as abas.
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const brl = (n) => 'R$ ' + n.toFixed(2).replace('.', ',');

const tela = {
  visao: localStorage.getItem('visao') || 'plataforma',
  aba: 'vendas',
  conversa: null,      // chave da conversa aberta
  notasVistas: null,   // ids já mostrados (para piscar as novas)
  dados: null,
};

// ── abas e visão ──
document.querySelectorAll('.abas button').forEach((b) =>
  b.addEventListener('click', () => {
    tela.aba = b.dataset.aba;
    tela.conversa = null;
    document.querySelectorAll('.abas button').forEach((x) => x.classList.toggle('ativa', x === b));
    for (const a of ['vendas', 'vendedores', 'conversas']) $(`#aba-${a}`).hidden = a !== tela.aba;
    desenhar();
  }),
);
$('#visao').addEventListener('change', (e) => {
  tela.visao = e.target.value;
  localStorage.setItem('visao', tela.visao);
  tela.conversa = null;
  tela.notasVistas = null;
  carregar();
});

// ── pré-cadastro ──
$('#form-vendedor').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const msg = $('#form-msg');
  const corpo = { nome: f.nome.value, telefone: f.telefone.value, lojaId: f.lojaId.value };
  const r = await fetch('/api/vendedores', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json();
  msg.className = 'msg' + (r.ok ? '' : ' erro');
  msg.textContent = r.ok ? `${corpo.nome} cadastrado. Peça para ele mandar "oi" no bot.` : j.erro;
  if (r.ok) { f.nome.value = ''; f.telefone.value = ''; carregar(); }
});

document.addEventListener('click', async (e) => {
  const aprovar = e.target.closest('[data-aprovar]');
  if (aprovar) {
    aprovar.disabled = true;
    await fetch(`/api/vendedores/${aprovar.dataset.aprovar}/aprovar`, { method: 'POST' });
    return carregar();
  }
  const abrir = e.target.closest('[data-conversa]');
  if (abrir) { tela.conversa = abrir.dataset.conversa; return desenhar(); }
  if (e.target.closest('.voltar')) { tela.conversa = null; return desenhar(); }
});

$('#zerar').addEventListener('click', async () => {
  if (!confirm('Zerar a demo? Apaga vendedores cadastrados, notas registradas e conversas do bot.')) return;
  await fetch('/api/reset', { method: 'POST' });
  tela.notasVistas = null;
  carregar();
});

// ── dados ──
async function carregar() {
  try {
    const r = await fetch(`/api/painel?visao=${encodeURIComponent(tela.visao)}`);
    tela.dados = await r.json();
    desenhar();
  } catch { /* servidor fora do ar: tenta de novo no próximo ciclo */ }
}
setInterval(carregar, 3000);
carregar();

function desenhar() {
  const d = tela.dados;
  if (!d) return;
  $('#titulo').textContent = d.visao.titulo;
  $('#pessoa').textContent = d.visao.pessoa;
  const sel = $('#visao');
  if (!sel.options.length) sel.innerHTML = d.opcoesVisao.map((o) => `<option value="${o.valor}">${esc(o.texto)}</option>`).join('');
  sel.value = tela.visao;
  $('#visao-vendedor').href = d.visaoVendedor;
  $('#cnpjs').innerHTML = '<b>CNPJs das lojas (para o cadastro no bot)</b>' + d.lojas.map((l) => `<div>${esc(l.nome)}: ${esc(l.cnpj)}</div>`).join('');
  $('#bot').innerHTML = d.bot ? `Bot: <a href="https://t.me/${esc(d.bot)}" target="_blank">@${esc(d.bot)}</a>` : 'Bot desligado';

  // loja do formulário: gerente só cadastra na loja dele
  const formLoja = $('#form-loja');
  const lojasForm = d.visao.tipo === 'gerente' ? d.lojas.filter((l) => l.id === d.visao.lojaId) : d.lojas;
  const atual = formLoja.value;
  formLoja.innerHTML = lojasForm.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('');
  if (lojasForm.some((l) => l.id === atual)) formLoja.value = atual;
  formLoja.hidden = d.visao.tipo === 'gerente';

  if (tela.aba === 'vendas') desenharVendas(d);
  if (tela.aba === 'vendedores') desenharVendedores(d);
  if (tela.aba === 'conversas') desenharConversas(d);
}

function desenharVendas(d) {
  const r = d.resumo;
  const novas = new Set();
  if (tela.notasVistas) for (const n of d.notas) if (!tela.notasVistas.has(n.id)) novas.add(n.id);
  tela.notasVistas = new Set(d.notas.map((n) => n.id));

  const numeros = `<div class="numeros">
    <div class="numero"><b>${r.unidadesIntegral}</b><span>produtos Integral vendidos ${esc(d.programa.periodo)}</span></div>
    <div class="numero"><b>${r.notas}</b><span>notas registradas</span></div>
    <div class="numero"><b>${r.participacao}%</b><span>da cesta é Integral</span></div>
    <div class="numero"><b>${r.vendedores}</b><span>vendedores no programa</span></div>
  </div>`;

  const rupturas = d.rupturas.length ? `<div class="cartao alerta"><h2>Alertas de ruptura</h2>
    ${d.rupturas.map((x) => `<p><b>${esc(x.loja)}:</b> ${esc(x.texto)}</p>`).join('')}</div>` : '';

  const notas = `<div class="cartao"><h2>Últimas notas</h2>
    ${d.notas.map((n) => `<div class="nota ${n.vivo ? 'viva' : ''} ${novas.has(n.id) ? 'nova' : ''}">
      <div class="topo"><span><span class="quem">${esc(n.vendedor)}</span>${d.visao.tipo === 'plataforma' ? ' · ' + esc(n.loja) : ''}${n.vivo ? '<span class="selo">via Telegram</span>' : ''}</span><span>${esc(n.quando)}</span></div>
      <ul>${n.itens.map((i) => `<li class="${i.integral ? '' : 'outra'}"><span>${i.qtd}x ${esc(i.nome)} <small class="marca">${i.integral ? '' : esc(i.marca)}</small></span><span>${brl(i.qtd * i.preco)}</span></li>`).join('')}</ul>
    </div>`).join('')}</div>`;

  const porLoja = d.porLoja.length ? `<div class="cartao"><h2>Por loja</h2><table>
    <tr><th>Loja</th><th class="num">Notas</th><th class="num">Produtos Integral</th><th class="num">Creatina</th></tr>
    ${d.porLoja.map((l) => `<tr><td>${esc(l.loja)}</td><td class="num">${l.notas}</td><td class="num">${l.unidades}</td><td class="num ${l.precoCreatina > 99.9 ? 'acima' : ''}">${l.precoCreatina ? brl(l.precoCreatina) : '-'}</td></tr>`).join('')}
  </table><p class="dica" style="margin:8px 0 0">Creatina: maior preço cobrado na loja. Sugerido: R$ 99,90.</p></div>` : '';

  const precos = `<div class="cartao"><h2>Preço na ponta</h2><table>
    <tr><th>Produto</th><th class="num">Sugerido</th><th class="num">Praticado</th></tr>
    ${d.precos.map((p) => `<tr><td>${esc(p.produto)}</td><td class="num">${brl(p.sugerido)}</td><td class="num ${p.max > p.sugerido ? 'acima' : ''}">${p.min == null ? '-' : p.min === p.max ? brl(p.min) : brl(p.min) + ' a ' + brl(p.max)}</td></tr>`).join('')}
  </table></div>`;

  $('#aba-vendas').innerHTML = numeros + rupturas + notas + porLoja + precos;
}

function desenharVendedores(d) {
  const meta = d.programa.metaSemanal;
  const alvo = d.programa.campanha.alvo;
  const pendentes = d.vendedores.filter((v) => v.status === 'pendente');
  const outros = d.vendedores.filter((v) => v.status !== 'pendente');
  const statusTexto = { pre: 'Pré-cadastrado · ainda não entrou no bot', ativo: 'No Telegram' };

  const blocoPendentes = pendentes.length ? `<div class="cartao alerta"><h2>Aguardando aprovação</h2>
    ${pendentes.map((v) => `<div class="vendedor"><div class="linha1"><span><b>${esc(v.nome)}</b><br><small>${esc(v.loja)} · ${esc(v.telefone)}</small></span>
      <button class="aprovar" data-aprovar="${v.id}">Aprovar</button></div></div>`).join('')}</div>` : '';

  const lista = `<div class="cartao"><h2>Vendedores</h2>
    ${outros.map((v) => `<div class="vendedor">
      <div class="linha1"><span><b>${esc(v.nome)}</b>${v.vivo ? '<span class="selo">novo</span>' : ''}${d.visao.tipo === 'plataforma' ? `<br><small>${esc(v.loja)}</small>` : ''}</span>
        <small>${v.ultima ? 'última venda ' + esc(v.ultima) : ''}${v.area ? `<br><a href="${v.area}" target="_blank">ver a área dele</a>` : ''}</small></div>
      ${v.status === 'pre' ? `<div class="status">${statusTexto.pre} · ${esc(v.telefone)}</div>` : `
      <div class="barra"><i style="width:${Math.min(100, (v.unidades / meta) * 100)}%"></i></div>
      <div class="status">Meta: ${v.unidades} de ${meta} produtos · Creatina: ${Math.min(v.creatinas, alvo)} de ${alvo}${v.creatinas >= alvo ? ' (campanha batida)' : ''} · ${v.notas} notas</div>`}
    </div>`).join('')}</div>`;

  $('#lista-vendedores').innerHTML = blocoPendentes + lista;
}

function desenharConversas(d) {
  const alvo = $('#aba-conversas');
  const aberta = d.conversas.find((c) => c.chave === tela.conversa);
  if (aberta) {
    const rolarFim = alvo.dataset.aberta !== aberta.chave || window.innerHeight + window.scrollY >= document.body.scrollHeight - 40;
    alvo.dataset.aberta = aberta.chave;
    alvo.innerHTML = `<div class="cartao"><button class="voltar">‹ Conversas</button>
      <h2>${esc(aberta.nome)} <small>· ${esc(aberta.loja)}</small></h2>
      <div class="bolhas">${aberta.mensagens.map((m) => `<div class="bolha ${m.de}">
        ${m.foto && m.foto !== 'erro' ? `<img src="/fotos/${esc(m.foto)}" alt="foto do cupom">` : ''}${m.foto && !m.texto ? '' : esc(m.texto)}
        <small>${m.de === 'ia' ? 'IA' : 'Vendedor'} · ${esc(m.em)}</small></div>`).join('')}</div></div>`;
    if (rolarFim) window.scrollTo(0, document.body.scrollHeight);
    return;
  }
  alvo.dataset.aberta = '';
  alvo.innerHTML = `<div class="cartao"><h2>Conversas com a IA</h2>
    ${d.conversas.length ? d.conversas.map((c) => {
      const u = c.mensagens.at(-1);
      const previa = u ? (u.foto && !u.texto ? '[foto do cupom]' : u.texto) : 'Sem mensagens ainda';
      return `<button class="conversa-item" data-conversa="${c.chave}">
        <div class="linha1" style="display:flex;justify-content:space-between"><b>${esc(c.nome)}${c.vivo ? '<span class="selo">ao vivo</span>' : ''}</b><small>${u ? esc(u.em) : ''}</small></div>
        <div class="previa">${esc(previa)}</div></button>`;
    }).join('') : '<p class="dica">Nenhuma conversa nesta visão.</p>'}</div>`;
}
