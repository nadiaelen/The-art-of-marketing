// ============================================================
//  CONFIGURATION
// ============================================================
// Second Edition sheet (the First Edition archive page has its own settings)
const SHEET_ID = '1ve1PigKe8-M4KxTfW243aORR9b4cPZfMtijwcPulDUA';
// Tab picked by its ID (gid) so renaming the tab can't break the gallery
const SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&gid=2073722506`;
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw0QIz2_ctF9sgYQpBmNjZS_QOzybxKKIdD5Ra-txOUb9lv1_tBLpifdfN8m8JupHKkrg/exec';
const LIKED_KEY = 'likedWorks_2e'; // separate from First Edition likes
// Like buttons appear only once the likes script link is filled in above
const LIKES_ON = APPS_SCRIPT_URL.startsWith('https://');

// ============================================================
//  COLUMN MAP — adjust numbers to match your Sheet column order
//  Count from 0: A=0, B=1, C=2, D=3, E=4, F=5 ...
//  Column A is always "Timestamp" (added automatically by Google Forms)
// ============================================================
const COL = {
  timestamp:   0,  // A — Timestamp
  email:       1,  // B — Email Address
  student:     2,  // C — Student Name (First and Last)
  unlvEmail:   3,  // D — UNLV Email Address
  major:       4,  // E — Major / Program of Study
  year:        5,  // F — Current Year of Study
  title:       6,  // G — Artwork Title
  category:    7,  // H — Submission Category
  description: 8,  // I — Artwork Description
  imageUrl:    9,  // J — Upload Artwork File
};

// ============================================================
//  STATE
// ============================================================
let allSubmissions = [];
let likesMap = {}; // { "Artwork Title": likeCount }

const galleryGrid    = document.getElementById('galleryGrid');
const searchInput    = document.getElementById('search');
const categorySelect = document.getElementById('categoryFilter');
const galleryBadge   = document.getElementById('galleryBadge');
const statCount      = document.getElementById('statCount');
const featuredList   = document.getElementById('featuredList');
const likedList      = document.getElementById('likedList');

// ============================================================
//  LOAD SHEET
// ============================================================
async function loadSheet() {
  galleryGrid.innerHTML = '<p class="loading-msg">Loading submissions…</p>';
  if (galleryBadge) galleryBadge.textContent = 'Loading…';

  try {
    const [res, likesRes] = await Promise.all([
      fetch(SHEET_CSV_URL),
      LIKES_ON ? fetch(`${APPS_SCRIPT_URL}?action=getLikes`).catch(() => null) : null
    ]);
    if (!res.ok) throw new Error('Network error');
    const csv = await res.text();
    if (likesRes && likesRes.ok) {
      likesMap = await likesRes.json();
    }
    // Faculty works sit in the same gallery, tagged "Faculty".
    // They can be liked but are not judged and not eligible for awards.
    allSubmissions = parseCSV(csv);

    const count = allSubmissions.length;
    if (statCount)    statCount.textContent    = count;
    const fac = allSubmissions.filter(i => i.faculty).length;
    if (galleryBadge) galleryBadge.textContent =
      `${count} work${count !== 1 ? 's' : ''}` + (fac ? ` · ${fac} by faculty` : '');

    populateFeatured();
    populateLiked();
    applyFilters();
  } catch (err) {
    galleryGrid.innerHTML = `
      <div class="error-msg">
        <p>⚠️ Could not load submissions.</p>
        <p><small>Make sure your Google Sheet is shared as "Anyone with the link can view", then click ↻ Refresh.</small></p>
      </div>`;
    if (galleryBadge) galleryBadge.textContent = 'Error';
    console.error('Sheet load error:', err);
  }
}

// ============================================================
//  CSV PARSER — handles multi-line quoted fields
// ============================================================
function parseCSV(csv) {
  const rows = [];
  let row = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    const next = csv[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((char === '\n' || (char === '\r' && next === '\n')) && !inQuotes) {
      if (char === '\r') i++;
      row.push(current.trim());
      if (row.some(cell => cell)) rows.push(row);
      row = [];
      current = '';
    } else {
      current += char;
    }
  }
  // last row
  row.push(current.trim());
  if (row.some(cell => cell)) rows.push(row);

  if (rows.length < 2) return [];

  return rows.slice(1)
    .filter(r => r.length > COL.title && r[COL.title]?.trim())
    .map(r => ({
      timestamp:   r[COL.timestamp]   || '',
      student:     r[COL.student]     || 'Anonymous',
      major:       r[COL.major]       || '',
      faculty:     /faculty/i.test(r[COL.year] || ''),
      title:       r[COL.title]       || 'Untitled',
      category:    r[COL.category]    || 'Uncategorized',
      description: r[COL.description] || '',
      imageUrl:    r[COL.imageUrl]    || '',
    }));
}

// ============================================================
//  MODAL
// ============================================================
let allItems = []; // store full items for modal access

function openModal(index) {
  const item = allItems[index];
  if (!item) return;

  const modal    = document.getElementById('modal');
  const imgWrap  = document.getElementById('modalImage');
  const tag      = document.getElementById('modalTag');
  const title    = document.getElementById('modalTitle');
  const student  = document.getElementById('modalStudent');
  const desc     = document.getElementById('modalDesc');
  const date     = document.getElementById('modalDate');

  // Image
  if (item.imageUrl) {
    imgWrap.innerHTML = `<img src="${escHtml(driveUrl(item.imageUrl))}" alt="${escHtml(item.title)}" onerror="this.parentElement.style.display='none'">`;
    imgWrap.style.display = 'block';
  } else {
    imgWrap.innerHTML = '';
    imgWrap.style.display = 'none';
  }

  tag.textContent     = (item.faculty ? 'Faculty · ' : '') + item.category.split('(')[0].trim();
  title.textContent   = item.title;
  student.textContent = item.student + (item.major ? ' · ' + item.major : '');
  desc.textContent    = item.description;
  date.textContent    = item.timestamp ? 'Submitted ' + formatDate(item.timestamp) : '';

  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(e) {
  if (e && e.target !== document.getElementById('modal') && !e.target.classList.contains('modal-close')) return;
  document.getElementById('modal').classList.remove('open');
  document.body.style.overflow = '';
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal({ target: document.getElementById('modal') });
});

// ============================================================
//  RENDER GALLERY
// ============================================================
function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? str.slice(0, max).trimEnd() + '…' : str;
}

function render(items) {
  if (items.length === 0) {
    galleryGrid.innerHTML = allSubmissions.length === 0
      ? '<p class="empty-msg">No works yet. Submissions open Thursday, December 10, 2026. Yours could be the first.</p>'
      : '<p class="empty-msg">No submissions match your search.</p>';
    return;
  }

  const liked = getLiked();
  allItems = items; // store for modal access
  galleryGrid.innerHTML = items.map((item, index) => {
    const alreadyLiked = liked.includes(item.title);
    const safeDesc  = escHtml(truncate(item.description, 300));
    const safeTitle = escHtml(truncate(item.title, 80));
    return `
    <article class="gallery-item" onclick="openModal(${index})">
      ${item.imageUrl ? `<div class="gallery-img"><img src="${escHtml(driveUrl(item.imageUrl))}" alt="${safeTitle}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>` : ''}
      <div class="tags">
        ${item.faculty ? '<span class="tag tag-faculty" title="Faculty Showcase: not judged, not eligible for awards">Faculty</span>' : ''}
        <span class="tag">${escHtml(item.category.split('(')[0].trim())}</span>
      </div>
      <h3>${safeTitle}</h3>
      <p class="student">${escHtml(item.student)}${item.major ? ' · ' + escHtml(item.major) : ''}</p>
      <p class="desc">${safeDesc}</p>
      <div class="footer" onclick="event.stopPropagation()">
        ${item.timestamp ? `<span>Submitted ${formatDate(item.timestamp)}</span>` : '<span></span>'}
        ${!LIKES_ON ? '' : `<button class="like-btn ${alreadyLiked ? 'liked' : ''}"
          ${alreadyLiked ? 'disabled title="You already liked this"' : ''}
          onclick="likeWork(this, '${escHtml(item.title).replace(/'/g, "\\'")}')">
          ♡ <span class="like-count">${likesMap[item.title] || 0}</span>
        </button>`}
      </div>
    </article>`;
  }).join('');
}

// ============================================================
//  FEATURED & MOST LIKED PANELS
//  Shows the first 3 entries in Featured, last 3 in Most Liked
//  (swap logic here once you have a "likes" or "featured" column)
// ============================================================
function populateFeatured() {
  if (!featuredList) return;
  const items = allSubmissions.slice(0, 3);
  featuredList.innerHTML = items.length
    ? items.map(item => `<div class="mini-item"><strong>${escHtml(item.title)}</strong><span>${escHtml(item.student)}</span></div>`).join('')
    : '<p class="note">No featured works yet.</p>';
}

function populateLiked() {
  if (!likedList) return;
  // Sort all submissions by like count descending, take top 5
  const sorted = [...allSubmissions]
    .map(item => ({ ...item, likes: likesMap[item.title] || 0 }))
    .filter(item => item.likes > 0)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 5);

  likedList.innerHTML = sorted.length
    ? sorted.map(item => `
        <div class="mini-item">
          <strong>${escHtml(item.title)}</strong>
          <span>${escHtml(item.student)} · ${item.likes} like${item.likes !== 1 ? 's' : ''}</span>
        </div>`).join('')
    : '<p class="note">No likes yet — be the first to vote!</p>';
}

// ============================================================
//  FILTER + SEARCH
// ============================================================
function applyFilters() {
  const q   = searchInput.value.toLowerCase().trim();
  const cat = categorySelect.value;

  const results = allSubmissions.filter(item => {
    const text = `${item.title} ${item.student} ${item.major} ${item.category} ${item.description}`.toLowerCase();
    // Match on the category's first word, so the filter keeps working
    // even if the form's category wording changes slightly
    const catOk = cat === 'All' ||
      (cat === 'Faculty' ? item.faculty : item.category.toLowerCase().includes(cat.toLowerCase()));
    return (!q || text.includes(q)) && catOk;
  });

  render(results);
}

// The home page has no search box or category filter; guard so the
// rest of the script (countdown, likes) still runs there.
if (searchInput)    searchInput.addEventListener('input', applyFilters);
if (categorySelect) categorySelect.addEventListener('change', applyFilters);

// ============================================================
//  HELPERS
// ============================================================
// Converts Google Drive share links to direct displayable image URLs
function driveUrl(url) {
  if (!url) return '';
  const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
  if (match) return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w600`;
  return url;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(ts) {
  try { return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return ts; }
}

// ============================================================
//  LIKES
// ============================================================
function getLiked() {
  try { return JSON.parse(localStorage.getItem(LIKED_KEY) || '[]'); }
  catch { return []; }
}

function saveLiked(liked) {
  try { localStorage.setItem(LIKED_KEY, JSON.stringify(liked)); }
  catch {}
}

async function likeWork(btn, title) {
  const liked = getLiked();
  if (liked.includes(title)) return; // already liked

  btn.disabled = true;
  btn.style.opacity = '0.6';
  try {
    const res = await fetch(`${APPS_SCRIPT_URL}?action=like&title=${encodeURIComponent(title)}`);
    const data = await res.json();
    if (data.success) {
      likesMap[title] = data.likes;
      btn.querySelector('.like-count').textContent = data.likes;
      btn.classList.add('liked');
      btn.title = 'You already liked this';
      liked.push(title);
      saveLiked(liked);
    }
  } catch (err) {
    console.error('Like error:', err);
    btn.disabled = false;
    btn.style.opacity = '1';
  }
}

// ============================================================
//  DEADLINE COUNTDOWN
// ============================================================
// Second Edition calendar. The countdown always targets the next
// milestone that hasn't happened yet, so it never needs editing mid-year.
// Times are Las Vegas local (PST -08:00 until Mar 14 2027, then PDT -07:00).
const MILESTONES = [
  { at: '2026-11-19T00:00:00-08:00', label: 'Second Edition · Next Up',      date: 'November 19', sub: 'The Creative Brief workshop · Thursday, November 19, 2026' },
  { at: '2026-12-10T00:00:00-08:00', label: 'Second Edition · Submissions Open', date: 'December 10', sub: 'Thursday, December 10, 2026 · Deadline March 15, 2027' },
  { at: '2027-03-15T23:59:59-07:00', label: 'Second Edition · Submissions Close', date: 'March 15',    sub: 'Monday, March 15, 2027 at 11:59 PM' },
  { at: '2027-04-01T00:00:00-07:00', label: 'Second Edition · Awards Ceremony',   date: 'April 1',     sub: 'Thursday, April 1, 2027' }
];
const SUBMISSION_DEADLINE = new Date('2027-03-15T23:59:59-07:00');

function updateCountdown() {
  const counter = document.getElementById('deadlineCounter');
  if (!counter) return;
  const now = new Date();

  // Highlight past / next steps in the calendar strip
  let nextFound = false;
  document.querySelectorAll('.cb-step').forEach(step => {
    const t = new Date(step.dataset.date);
    step.classList.toggle('is-past', t <= now);
    const isNext = !nextFound && t > now;
    step.classList.toggle('is-next', isNext);
    if (isNext) nextFound = true;
  });

  // After the deadline, disable any submission-form links on the page
  if (now >= SUBMISSION_DEADLINE) {
    document.querySelectorAll('a[href*="viewform"]').forEach(btn => {
      btn.style.pointerEvents = 'none';
      btn.style.opacity = '0.4';
      btn.title = 'Submissions are closed';
    });
  }

  const next = MILESTONES.find(m => new Date(m.at) > now);
  const labelEl = document.querySelector('.deadline-label');
  const dateEl  = document.querySelector('.deadline-date');
  const subEl   = document.querySelector('.deadline-sub');

  if (!next) {
    if (labelEl) labelEl.textContent = 'Second Edition';
    if (dateEl)  dateEl.textContent  = 'Thank you';
    if (subEl)   subEl.textContent   = 'The Second Edition is complete. See you next year.';
    counter.innerHTML = '';
    return;
  }

  if (labelEl) labelEl.textContent = next.label;
  if (dateEl)  dateEl.textContent  = next.date;
  if (subEl)   subEl.textContent   = next.sub;
  const diff = new Date(next.at) - now;

  const days  = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const mins  = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const secs  = Math.floor((diff % (1000 * 60)) / 1000);
  counter.innerHTML = `
    <div class="dc-unit"><span class="dc-num">${days}</span><span class="dc-label">Days</span></div>
    <div class="dc-unit"><span class="dc-num">${String(hours).padStart(2,'0')}</span><span class="dc-label">Hrs</span></div>
    <div class="dc-unit"><span class="dc-num">${String(mins).padStart(2,'0')}</span><span class="dc-label">Min</span></div>
    <div class="dc-unit"><span class="dc-num">${String(secs).padStart(2,'0')}</span><span class="dc-label">Sec</span></div>`;
}

function filterCategory(cat) {
  const select = document.getElementById('categoryFilter');
  if (select) {
    select.value = cat;
    applyFilters();
  }
  document.getElementById('gallery-feed')?.scrollIntoView({ behavior: 'smooth' });
}

// ============================================================
//  INIT
// ============================================================
// "Copy link" next to the QR code
const copyBtn = document.getElementById('copyFormLink');
if (copyBtn) copyBtn.addEventListener('click', async () => {
  const link = copyBtn.dataset.link;
  try { await navigator.clipboard.writeText(link); copyBtn.textContent = 'Copied!'; }
  catch { window.prompt('Copy this link:', link); return; }
  setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 2000);
});

if (galleryGrid) loadSheet();   // only pages with a gallery need the sheet
updateCountdown();
setInterval(updateCountdown, 1000);
