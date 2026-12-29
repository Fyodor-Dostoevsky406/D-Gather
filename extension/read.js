// Lectores de página. Devuelven texto; nunca nombres de usuario, formularios ni campos.
var MargenRead = (() => {
  const clean = (s) => String(s || '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };

  function sensitive(doc) {
    return [...doc.querySelectorAll('input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"],input[name*="cardnumber" i]')].some(shown);
  }

  function flattenReddit(listing, out = []) {
    for (const child of listing?.data?.children || []) {
      const d = child.data;
      if (child.kind !== 't1' || !d) continue;
      const gone = d.body === '[deleted]' || d.body === '[removed]' || d.stickied || d.author === 'AutoModerator';
      if (!gone && d.body) out.push({ text: clean(d.body).slice(0, 2000), score: d.score_hidden ? undefined : d.score, depth: d.depth || 0 });
      if (d.replies) flattenReddit(d.replies, out);
    }
    return out;
  }

  async function reddit(doc, loc, get) {
    const m = loc.pathname.match(/^\/(?:r|user)\/([^/]+)\/comments\/([a-z0-9]+)/i);
    if (!m) return null;
    try {
      const r = await get(`${loc.origin}/comments/${m[2]}.json?limit=200&sort=top&raw_json=1`);
      if (r.ok && /json/.test(r.headers.get('content-type') || '')) {
        const [post, tree] = await r.json();
        const p = post.data.children[0].data;
        return { via: 'reddit', section: `r/${p.subreddit}${p.link_flair_text ? ' · ' + p.link_flair_text : ''}`, heading: p.title,
          text: clean(p.selftext) || (p.is_self ? '' : `Enlace a ${p.domain}`), comments: flattenReddit(tree), totalComments: p.num_comments };
      }
    } catch { /* sin sesión o bloqueado: se lee lo que haya en la página */ }
    const post = doc.querySelector('shreddit-post');
    const comments = [...doc.querySelectorAll('shreddit-comment')].map((c) => ({
      text: clean((c.querySelector(':scope > [slot="comment"]') || c).textContent).slice(0, 2000),
      score: Number(c.getAttribute('score')) || undefined, depth: Number(c.getAttribute('depth')) || 0,
    })).filter((c) => c.text);
    return { via: 'reddit-visible', section: `r/${m[1]}`, heading: post?.getAttribute('post-title') || doc.title,
      text: clean(post?.querySelector('[slot="text-body"]')?.textContent), comments, totalComments: Number(post?.getAttribute('comment-count')) || comments.length };
  }

  function hackerNews(doc, loc) {
    if (loc.hostname !== 'news.ycombinator.com' || loc.pathname !== '/item') return null;
    const comments = [...doc.querySelectorAll('tr.comtr')].map((tr) => ({
      text: clean(tr.querySelector('.commtext')?.textContent).slice(0, 2000), depth: Number(tr.querySelector('.ind')?.getAttribute('indent')) || 0,
    })).filter((c) => c.text);
    return { via: 'hn', section: 'Hacker News', heading: doc.querySelector('.titleline a')?.textContent, text: clean(doc.querySelector('.toptext')?.textContent), comments, totalComments: comments.length };
  }

  function youtube(doc, loc) {
    if (!/(^|\.)youtube\.com$/.test(loc.hostname) || loc.pathname !== '/watch') return null;
    const comments = [...doc.querySelectorAll('ytd-comment-view-model #content-text, ytd-comment-renderer #content-text')].map((c) => ({ text: clean(c.textContent).slice(0, 1200), depth: 0 }));
    const about = doc.querySelector('ytd-watch-metadata #description-inline-expander, #description')?.textContent || doc.querySelector('meta[name=description]')?.content;
    return { via: 'youtube', section: 'YouTube · ' + clean(doc.querySelector('ytd-channel-name a')?.textContent), heading: clean(doc.querySelector('h1.ytd-watch-metadata, ytd-watch-metadata h1')?.textContent),
      text: 'Descripción del vídeo (no se ha visto ni escuchado el vídeo):\n' + clean(about).slice(0, 6000), comments, totalComments: comments.length };
  }

  const SKIP = 'nav,header,footer,aside,form,script,style,noscript,template,button,select,textarea,input,svg,iframe,[role=navigation],[role=banner],[role=contentinfo],[role=search],[aria-hidden=true],[hidden]';
  const COMMENT = '[itemtype*="schema.org/Comment"],[itemprop=comment],li.comment,article.comment,div.comment,[id^="comment-"]';
  function mainOf(doc) {
    const weigh = (el) => [...el.querySelectorAll('p,li,blockquote,pre,dd')].reduce((n, p) => n + (p.closest(SKIP) ? 0 : p.textContent.trim().length), 0);
    const spots = [...doc.querySelectorAll('article,main,[role=main],#content,.content,.post,.entry-content,#mw-content-text')].map((el) => [el, weigh(el)]);
    const best = Math.max(0, ...spots.map((s) => s[1]));
    // El más pequeño que conserva casi todo el texto.
    const tight = spots.filter((s) => s[1] > 400 && s[1] >= best * 0.8).sort((a, b) => a[0].getBoundingClientRect().width - b[0].getBoundingClientRect().width)[0];
    return tight ? tight[0] : doc.body;
  }
  function article(doc, loc) {
    const main = mainOf(doc);
    const text = [...main.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,dd,dt,td,figcaption')]
      .filter((el) => !el.closest(SKIP) && !el.closest(COMMENT) && !el.parentElement.closest('li,blockquote,td'))
      .map((el) => clean(el.textContent)).filter((t) => t.length > 1).join('\n').slice(0, 120000);
    const comments = [...doc.querySelectorAll(COMMENT)].filter((c) => !c.parentElement.closest(COMMENT)).slice(0, 300)
      .map((c) => ({ text: clean(c.textContent).slice(0, 1200), depth: 0 })).filter((c) => c.text.length > 20);
    return { via: 'articulo', section: loc.hostname.replace(/^www\./, ''), heading: clean(doc.querySelector('h1')?.textContent) || doc.title, text, comments, totalComments: comments.length };
  }

  function column(doc) {
    const el = doc.querySelector('shreddit-post') || doc.querySelector('ytd-watch-flexy #primary') || mainOf(doc);
    const r = el.getBoundingClientRect();
    return { left: Math.max(0, r.left), right: Math.min(innerWidth, r.right) };
  }

  async function page(doc, loc, get) {
    if (sensitive(doc)) return { sensitive: true };
    const special = await reddit(doc, loc, get) || hackerNews(doc, loc) || youtube(doc, loc);
    return special || article(doc, loc);
  }
  return { page, column, sensitive, flattenReddit };
})();
if (typeof module !== 'undefined') module.exports = MargenRead;
