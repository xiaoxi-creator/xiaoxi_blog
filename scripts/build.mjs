import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = {
  name: 'xiaoxi 的建站手记',
  author: 'xiaoxi（小嘻）',
  heroTitle: '看看这个网站，我能坚持到哪里。',
  heroLead: '这是我从零开始用 vibe coding 搭的个人博客。',
};

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CONTENT_DIR = path.join(ROOT_DIR, 'content');
const SRC_DIR = path.join(ROOT_DIR, 'src');

const THEME_INIT_SCRIPT = `(function(){try{var k='xiaoxi-blog-theme';var s=localStorage.getItem(k);var t=(s==='dark'||s==='light')?s:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}})();`;

function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { data: {}, body: normalized };
  }
  const endIndex = normalized.indexOf('\n---\n', 4);
  if (endIndex === -1) {
    return { data: {}, body: normalized };
  }
  const frontmatterBlock = normalized.slice(4, endIndex);
  const body = normalized.slice(endIndex + 5).trim();
  const data = {};
  for (const line of frontmatterBlock.split('\n')) {
    const colonIndex = line.indexOf(':');
    if (colonIndex === -1) {
      continue;
    }
    const key = line.slice(0, colonIndex).trim();
    const rawValue = line.slice(colonIndex + 1).trim();
    const value = rawValue.replace(/^["'](.*)["']$/, '$1');
    data[key] = value;
  }
  return { data, body };
}

function renderInline(text) {
  const tokens = [];
  const stash = (html) => {
    const index = tokens.push(html) - 1;
    return `\u0000TOKEN_${index}\u0000`;
  };

  let output = text;

  output = output.replace(/\{\{\s*theme-toggle\s*\}\}/g, () =>
    stash('<button type="button" class="theme-toggle theme-toggle--inline" data-theme-toggle aria-pressed="false">关灯</button>')
  );

  output = output.replace(/`([^`]+)`/g, (_, code) =>
    stash(`<code>${escapeHtml(code)}</code>`)
  );

  output = output.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) =>
    stash(`<img src="${escapeHtml(src.trim())}" alt="${escapeHtml(alt)}" loading="lazy">`)
  );

  output = output.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) =>
    stash(`<a href="${escapeHtml(href.trim())}">${escapeHtml(label)}</a>`)
  );

  output = escapeHtml(output);
  output = output.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  output = output.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  return output.replace(/\u0000TOKEN_(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
}

function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    if (line.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      html.push('<hr>');
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(headingMatch[1].length, 3);
      const tag = level === 1 ? 'h2' : `h${level}`;
      html.push(`<${tag}>${renderInline(headingMatch[2].trim())}</${tag}>`);
      i += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quoteLines.push(lines[i].slice(2));
        i += 1;
      }
      html.push(`<blockquote><p>${renderInline(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^[-*]\s+/, ''))}</li>`);
        i += 1;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paragraphLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].startsWith('```') &&
      !lines[i].startsWith('> ') &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      !/^---+$/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    const paragraphHtml = renderInline(paragraphLines.join(' '));
    html.push(`<p>${paragraphHtml}</p>`);
  }

  return html.join('\n');
}

function formatDate(dateStr) {
  if (!dateStr) {
    return '';
  }
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return dateStr;
  }
  return `${match[1]} 年 ${Number(match[2])} 月 ${Number(match[3])} 日`;
}

function renderLayout({ title, basePath, currentNav, content, footerNote = '' }) {
  const pageTitle = title ? `${title} · ${SITE.name}` : SITE.name;
  const aboutCurrent = currentNav === 'about' ? ' aria-current="page"' : '';
  const footerExtra = footerNote ? `<p class="footer-note">${escapeHtml(footerNote)}</p>` : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(pageTitle)}</title>
  <script>${THEME_INIT_SCRIPT}</script>
  <link rel="stylesheet" href="${basePath}assets/styles.css">
</head>
<body>
  <div class="site-wrap">
    <header class="site-header">
      <a class="site-brand" href="${basePath}index.html">${escapeHtml(SITE.name)}</a>
      <nav class="site-nav" aria-label="主导航">
        <a class="nav-link" href="${basePath}about.html"${aboutCurrent}>关于我</a>
        <button type="button" class="theme-toggle theme-toggle--header" data-theme-toggle aria-pressed="false">关灯</button>
      </nav>
    </header>
    <main class="site-main">
      ${content}
    </main>
    <footer class="site-footer">
      <p class="footer-credit">${escapeHtml(SITE.author)} · 从零开始建站中</p>
      ${footerExtra}
    </footer>
  </div>
  <script src="${basePath}assets/theme.js" defer></script>
</body>
</html>
`;
}

function renderPostListItem(post, { isLead, isFirstPost }) {
  const summaryHtml = isLead && post.summary
    ? `<p class="post-list-summary">${escapeHtml(post.summary)}</p>`
    : '';
  const firstNoteHtml = isFirstPost
    ? '<span class="post-list-note">从第一篇看起</span>'
    : '';
  const draftHtml = post.status === 'draft'
    ? '<span class="draft-badge">草稿</span>'
    : '';
  const dateHtml = post.date
    ? `<time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDate(post.date))}</time>`
    : '';
  const itemClass = isLead ? 'post-list-item post-list-item--lead' : 'post-list-item';

  return `<li class="${itemClass}">
    <a class="post-list-link" href="posts/${encodeURIComponent(post.slug)}.html">
      <span class="post-list-title">${escapeHtml(post.title)}</span>
      ${summaryHtml}
      <span class="post-list-meta">
        ${dateHtml}
        ${firstNoteHtml}
        ${draftHtml}
      </span>
    </a>
  </li>`;
}

function renderHomePage({ posts, firstPost, includeDrafts }) {
  const listHtml = posts.length > 0
    ? `<ul class="post-list">
        ${posts
          .map((post, index) =>
            renderPostListItem(post, {
              isLead: index === 0,
              isFirstPost: Boolean(firstPost && post.slug === firstPost.slug),
            })
          )
          .join('\n')}
      </ul>`
    : '<p class="empty-state">第一篇手记还在写</p>';

  const content = `<section class="hero">
      <h1 class="hero-title">${escapeHtml(SITE.heroTitle)}</h1>
      <p class="hero-lead">${escapeHtml(SITE.heroLead)}</p>
    </section>
    <section class="section-block" aria-labelledby="recent-heading">
      <h2 id="recent-heading" class="section-label">最近手记</h2>
      ${listHtml}
    </section>`;

  const footerNote = includeDrafts ? '本地预览模式：草稿仅此处可见，正式构建不包含草稿。' : '';

  return renderLayout({
    title: '',
    basePath: './',
    currentNav: 'home',
    content,
    footerNote,
  });
}

function renderPostPage(post) {
  const draftBanner = post.status === 'draft'
    ? '<p class="draft-banner">草稿预览：确认发布时请将 status 改为 published。</p>'
    : '';

  const content = `<article>
      <header class="article-header">
        <h1 class="article-title">${escapeHtml(post.title)}</h1>
        <div class="article-meta">
          <time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDate(post.date))}</time>
          <span>·</span>
          <span>${escapeHtml(SITE.author)}</span>
          ${post.status === 'draft' ? '<span class="draft-badge">草稿</span>' : ''}
        </div>
        ${draftBanner}
      </header>
      <div class="prose">
        ${post.html}
      </div>
      <footer class="article-footer">
        <a class="text-link" href="../index.html">回首页看其他手记</a>
      </footer>
    </article>`;

  return renderLayout({
    title: post.title,
    basePath: '../',
    currentNav: 'post',
    content,
  });
}

function renderAboutPage(about, firstPost) {
  const firstPostSection = firstPost
    ? `<p class="about-guide">如果你是第一次来到这里，可以从下面的开站手记看起。</p>
      <footer class="article-footer article-footer--plain">
        <a class="text-link" href="posts/${encodeURIComponent(firstPost.slug)}.html">读开站手记</a>
      </footer>`
    : '';

  const content = `<article>
      <header class="article-header article-header--compact">
        <h1 class="article-title">${escapeHtml(about.title)}</h1>
      </header>
      <div class="prose">
        ${about.html}
      </div>
      ${firstPostSection}
    </article>`;

  return renderLayout({
    title: '关于我',
    basePath: './',
    currentNav: 'about',
    content,
  });
}

async function readPosts(postsDir, includeDrafts) {
  let entries;
  try {
    entries = await fs.readdir(postsDir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const posts = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }
    const filePath = path.join(postsDir, entry.name);
    const raw = await fs.readFile(filePath, 'utf8');
    const { data, body } = parseFrontmatter(raw);
    const status = data.status === 'draft' ? 'draft' : 'published';
    if (!includeDrafts && status !== 'published') {
      continue;
    }
    const slug = data.slug || entry.name.replace(/\.md$/, '');
    posts.push({
      slug,
      title: data.title || slug,
      date: data.date || '',
      order: Number(data.order || 0),
      summary: data.summary || '',
      status,
      first: data.first === 'true',
      html: renderMarkdown(body),
    });
  }

  posts.sort((a, b) => {
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    if (a.order !== b.order) {
      return b.order - a.order;
    }
    return a.slug.localeCompare(b.slug);
  });

  return posts;
}

async function readAbout(contentDir) {
  const aboutPath = path.join(contentDir, 'about.md');
  const raw = await fs.readFile(aboutPath, 'utf8');
  const { data, body } = parseFrontmatter(raw);
  return {
    title: data.title || '给大家讲一下我平平无奇的个人简介',
    html: renderMarkdown(body),
  };
}

export async function buildSite({
  includeDrafts = false,
  outDir = path.join(ROOT_DIR, 'dist'),
  contentDir = DEFAULT_CONTENT_DIR,
} = {}) {
  const postsDir = path.join(contentDir, 'posts');
  const posts = await readPosts(postsDir, includeDrafts);
  const about = await readAbout(contentDir);

  const firstPost = posts.find((post) => post.first) || posts[posts.length - 1] || null;

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(path.join(outDir, 'posts'), { recursive: true });
  await fs.mkdir(path.join(outDir, 'assets'), { recursive: true });

  await fs.copyFile(path.join(SRC_DIR, 'styles.css'), path.join(outDir, 'assets', 'styles.css'));
  await fs.copyFile(path.join(SRC_DIR, 'theme.js'), path.join(outDir, 'assets', 'theme.js'));

  const homeHtml = renderHomePage({ posts, firstPost, includeDrafts });
  await fs.writeFile(path.join(outDir, 'index.html'), homeHtml, 'utf8');

  const aboutHtml = renderAboutPage(about, firstPost);
  await fs.writeFile(path.join(outDir, 'about.html'), aboutHtml, 'utf8');

  for (const post of posts) {
    const postHtml = renderPostPage(post);
    await fs.writeFile(path.join(outDir, 'posts', `${post.slug}.html`), postHtml, 'utf8');
  }

  return {
    outDir,
    postCount: posts.length,
    draftCount: posts.filter((post) => post.status === 'draft').length,
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const includeDrafts = process.argv.includes('--drafts');
  const result = await buildSite({ includeDrafts });
  console.log(`Built ${result.postCount} post(s) to ${result.outDir}`);
}
