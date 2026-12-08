import { translate } from './i18n.mjs';
import { renderPublicHeader, renderPublicGuide } from './public-guide.mjs';
import { renderPublicArchive } from './public-archive.mjs';
import { publicArchive } from './archive-data.mjs';

const main = document.querySelector('#main');
const header = document.querySelector('#site-header');
const footer = document.querySelector('#site-footer');
const modal = document.querySelector('#modal');
const compareBar = document.querySelector('#compare-bar');
const toast = document.querySelector('#toast');
const key = 'msba-coursebook-v1';
const isOffline = typeof offlineReviews === 'function';
// The offline exporter embeds these modules in the standalone file.
let catalogData = isOffline ? { courses, locations, catalogNotes, catalogSources, facultyProfiles, msbaFacultyDirectory } : null;
let planningViews = isOffline ? { renderPlanner, renderCompare } : null;
let reviewEditorViews = isOffline ? { renderReviewEditor, renderReviewMarkdown, reviewEditorTopics } : null;
let globalSearchViews = isOffline ? { renderGlobalSearchDialog, renderGlobalSearchPage, renderGlobalSearchTrigger, globalSearchHref, globalSearchTypes } : null;
const courseIndex = new Map();
const emailSuffix = '@connect.ust.hk';
const emailPrefixPattern = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const terms = ['spring', 'fall'];
const ratingLevels = [5, 4, 3, 2, 1];
const detailReviewFields = {
  'detail-review-rating': 'rating',
  'detail-review-section': 'section',
  'detail-review-sort': 'sort',
};
const locales = {
  zh: { label: '简体中文', tag: 'zh-CN' },
  'zh-Hant': { label: '繁體中文', tag: 'zh-Hant-HK' },
  en: { label: 'English', tag: 'en' },
};

function readPreferences() {
  try { return JSON.parse(localStorage.getItem(key)) || {}; }
  catch { return {}; }
}

const saved = readPreferences();
const state = {
  lang: Object.hasOwn(locales, saved.lang) ? saved.lang : 'zh',
  plan: saved.plan || {},
  compare: [...new Set(Array.isArray(saved.compare) ? saved.compare : [])],
  planTerm: terms.includes(saved.planTerm) ? saved.planTerm : 'spring',
  filter: { q: '', kind: 'all', half: 'all', term: 'all' },
  reviewFilter: { code: 'all', sort: 'new' },
  detailReviewFilters: new Map(),
  reviews: [],
  reviewsStatus: 'loading',
  auth: { status: isOffline ? 'offline' : 'idle', account: null, enabled: false, legacyReviews: 0 },
};
function indexCoursebook() {
  for (const course of catalogData.courses) courseIndex.set(course.key, course);
  state.plan = Object.fromEntries(Object.entries(state.plan).filter(([code, id]) =>
    courseIndex.get(code)?.sections.some(section => section.id === id)));
  state.compare = state.compare.filter(code => courseIndex.has(code)).slice(0, 3);
}

async function loadCoursebook() {
  if (!catalogData) {
    // Fetch the gated data and views only after the server has confirmed the session.
    [catalogData, planningViews, reviewEditorViews, globalSearchViews] = await Promise.all([
      import('./catalog.mjs'), import('./planner.mjs'), import('./review-editor.mjs'), import('./global-search.mjs'),
    ]);
    for (const href of ['/planner.css', '/review-editor.css', '/global-search.css']) {
      const stylesheet = document.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = href;
      document.head.append(stylesheet);
    }
  }
  indexCoursebook();
}
const t = (zh, en) => translate(state.lang, zh, en);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
));
const normalizeSearch = value => translate('zh-Hant', String(value ?? ''), '').toLowerCase().replace(/[\s\p{P}]/gu, '');
const codeOf = code => esc(code);
const nav = [
  ['community', '#/community', '社区首页', 'Community home'],
  ['courses', '#/courses', '课程目录', 'Courses'],
  ['plan', '#/plan', '我的课表', 'My plan'],
  ['compare', '#/compare', '课程对比', 'Compare'],
  ['reviews', '#/reviews', '同学点评', 'Reviews'],
];
const assessments = {
  exam: ['考试为主', 'Exam-led'], project: ['项目为主', 'Project-led'],
  mixed: ['考试和项目', 'Exam and project'], coursework: ['平时作业', 'Coursework'], other: ['其他', 'Other'],
};
const campusZh = { 'clear-water-bay': '清水湾', 'kwun-tong': '观塘', 'admiralty': '金钟' };
const campusEn = { 'clear-water-bay': 'Clear Water Bay', 'kwun-tong': 'Kwun Tong', 'admiralty': 'Admiralty' };
const venue = id => t(campusZh[id] || '', campusEn[id] || '');
const weekday = day => t(
  ['', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'][day] || '',
  ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day] || ''
);
const termName = term => term === 'spring' ? t('春季', 'Spring') : t('秋季', 'Fall');
const offeringTermName = term => `${termName(term)} ${term === 'fall' ? '2026' : '2027'}`;
function halfName(half, term) {
  if (!half) return t('全学期', 'Full term');
  const halfLabel = half === 1 ? t('上半学期', 'First half') : t('下半学期', 'Second half');
  return term ? t(`${termName(term)}${halfLabel}`, `${termName(term)} · ${halfLabel}`) : halfLabel;
}
const teacherPending = () => t('课表未列教师', 'Instructor not listed');
const kindName = kind => kind === 'required' ? t('必修', 'Required') : t('选修', 'Elective');
const star = rating => '★'.repeat(rating) + '☆'.repeat(5 - rating);

function persist() {
  try { localStorage.setItem(key, JSON.stringify({ lang: state.lang, plan: state.plan, compare: state.compare, planTerm: state.planTerm })); }
  catch { /* The current session can still use the page. */ }
}

function targetRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  const queryStart = hash.indexOf('?');
  const path = queryStart === -1 ? hash : hash.slice(0, queryStart);
  const params = new URLSearchParams(queryStart === -1 ? '' : hash.slice(queryStart + 1));
  const [page, item] = path.split('/');
  const id = item && /^[A-Za-z0-9-]{1,65}$/.test(item) ? item.toUpperCase() : '';
  return { page: page || 'home', id, params };
}

const mark = '<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
const isPublicPage = (page = targetRoute().page) => page === 'home' || page === 'archive';
const signInRequired = () => !isOffline && !state.auth.account;
const accountButtonLabel = () => isOffline || state.auth.account ? t('账户', 'Account') : t('登录', 'Sign in');
function languageSelect() {
  return `<select id="locale-filter" class="language-select" aria-label="${t('界面语言', 'Interface language')}">
    ${Object.entries(locales).map(([key, { label, tag }]) =>
      `<option value="${key}" lang="${tag}" ${state.lang === key ? 'selected' : ''}>${label}</option>`).join('')}
  </select>`;
}

function renderHeader(active) {
  header.innerHTML = `<div class="shell header-row">
    <a class="brand" href="#/" aria-label="MSBA Coursebook ${t('入学导览', 'incoming student guide')}">${mark}MSBA Coursebook</a>
    <nav class="main-nav" aria-label="${t('主导航', 'Main navigation')}">${nav.map(([key, href, zh, en]) =>
      `<a href="${href}" ${active === key ? 'aria-current="page"' : ''}>${t(zh, en)}</a>`).join('')}</nav>
    <div class="header-tools">${isOffline ? `<span class="tag offline-badge">${t('离线版', 'Offline')}</span>` : ''}<span class="header-cohort">2026–27 · Full-time</span>
      ${globalSearchViews.renderGlobalSearchTrigger(t)}
      ${languageSelect()}
      <button type="button" id="header-account" class="button secondary header-account" data-action="account-open" aria-haspopup="dialog" aria-label="${accountButtonLabel()}">
        <span class="account-icon" aria-hidden="true"></span><span class="header-account-label">${accountButtonLabel()}</span>
      </button></div>
  </div>`;
  footer.innerHTML = `<div class="shell footer-row"><span><strong>MSBA Coursebook</strong> · ${t('港科大 MSBA 学生社区', 'HKUST MSBA student community')}</span>
    <span class="footer-links"><a href="#/archive">${t('往届课表', 'Past timetables')}</a>
    <a href="#/sources">${t('数据来源与社区规则', 'Sources and community guidelines')}</a>
    <a href="https://w5.ab.ust.hk/wcq/cgi-bin/2610/subject/ISOM" target="_blank" rel="noopener">${t('校方秋季课表', 'University Fall schedule')}</a></span></div>`;
  document.querySelector('.skip-link').textContent = t('跳到主要内容', 'Skip to content');
}

function stats() {
  const values = [
    ['▤', catalogData.courses.length, t('秋春开课记录', 'Fall and Spring offerings')],
    ['⊞', catalogData.courses.reduce((sum, course) => sum + course.sections.length, 0), t('教学班次', 'Class sections')],
    ['⌖', Object.keys(catalogData.locations).length, t('上课地点', 'Teaching locations')],
  ];
  return `<div class="stats" aria-label="${t('学年课程概览', 'Academic-year course overview')}">${values.map(([icon, number, label]) =>
    `<div class="stat"><span class="stat-icon" aria-hidden="true">${icon}</span><div><b>${number}</b><span>${label}</span></div></div>`).join('')}</div>`;
}

function communityHome() {
  return `<section class="hero" aria-labelledby="home-title">
    <div class="hero-content">
      <span class="eyebrow term-mark">HKUST MSBA · 2026–27</span>
      <h1 id="home-title">${t('港科大 MSBA 选课社区', 'Plan your MSBA semester')}</h1>
      <p>${t('查秋春两季的班次和考试，比较选修课，排出自己的课表。', 'Find Fall and Spring classes and exams, compare electives, and build your timetable.')}</p>
      <div class="hero-actions"><a class="button" href="#/courses/spring">${t('查春季课程', 'Browse Spring courses')}</a>
        <a class="button secondary" href="#/plan">${t('打开我的课表', 'Open my plan')}</a></div>
    </div>
    <div class="hero-photo"><span class="hero-loc">${t('李兆基商学大楼', 'Lee Shau Kee Business Building')}</span></div>
  </section>
  ${stats()}
  ${catalog(true)}`;
}

function catalog(onHome) {
  return `<div class="dashboard">
    <section aria-labelledby="catalog-title">
      <div class="catalog-head"><div><${onHome ? 'h2' : 'h1'} id="catalog-title">${t(onHome ? '本学年课程' : '课程目录', onHome ? 'Courses this year' : 'Course catalog')}</${onHome ? 'h2' : 'h1'}>
        <p class="muted small">${t('2026–27 · 全日制一年级', '2026–27 · Full-time Year 1')}</p></div>
        <a class="text-link small" href="#/sources">${t('课表来源', 'Sources')}</a></div>
      <div class="catalog-filters">
        <div class="catalog-period-filters">
          <div class="segment term-switch" role="group" aria-label="${t('选择学期', 'Choose term')}">
            ${[['fall', t('秋季 2026', 'Fall 2026')], ['spring', t('春季 2027', 'Spring 2027')], ['all', t('全部学期', 'All terms')]].map(([term, label]) =>
              `<button type="button" data-action="term-filter" data-value="${term}" aria-pressed="${state.filter.term === term}">${label}</button>`).join('')}
          </div>
          ${terms.includes(state.filter.term) ? `<div class="segment stage-switch" role="group" aria-label="${t('学期阶段', 'Term stage')}">
            ${[['all', t('全部阶段', 'All stages')], ['1', halfName(1)], ['2', halfName(2)]].map(([stage, label]) =>
              `<button type="button" data-action="half-filter" data-value="${stage}" aria-pressed="${state.filter.half === stage}">${label}</button>`).join('')}
          </div>` : ''}
        </div>
        <div class="search-wrap"><input type="search" id="course-search" class="search-input"
          aria-label="${t('搜索课名、课号或老师', 'Search course title, code, or instructor')}"
          placeholder="${t('搜索课名、课号或老师', 'Search course title, code, or instructor')}"
          value="${esc(state.filter.q)}"></div>
        <div class="segment kind-switch" role="group" aria-label="${t('课程类别', 'Course type')}">
          ${[['all', t('全部', 'All')], ['required', t('必修', 'Required')], ['elective', t('选修', 'Elective')]].map(([key, label]) =>
            `<button type="button" data-action="kind-filter" data-value="${key}" aria-pressed="${state.filter.kind === key}">${label}</button>`).join('')}
        </div>
      </div>
      <div id="course-results">${renderCourseResults()}</div>
    </section>
    ${sidebar()}
  </div>`;
}

function renderCourseResults() {
  const q = normalizeSearch(state.filter.q);
  const found = catalogData.courses.filter(course =>
    (state.filter.term === 'all' || course.term === state.filter.term) &&
    (state.filter.kind === 'all' || course.kind === state.filter.kind) &&
    (state.filter.half === 'all' || String(course.half) === state.filter.half) &&
    (!q || [course.code, course.title, course.titleZh, ...course.sections.flatMap(section =>
      [section.teacher, catalogData.facultyProfiles[section.teacher]?.name, section.room, venue(section.campus), campusZh[section.campus], campusEn[section.campus]])
    ].some(value => normalizeSearch(value).includes(q)))
  );
  return `<p class="result-head" role="status">${t(`${found.length} 条开课记录`, `${found.length} offering${found.length === 1 ? '' : 's'}`)}</p>
    ${found.length ? `<div class="course-grid">${found.map(courseCard).join('')}</div>` :
      `<div class="empty"><strong>${t('没有匹配的课程', 'No matching courses')}</strong>
        ${t('试试课号、老师姓名或清除筛选。', 'Try a course code, instructor name, or clear the filters.')}
        <div><button class="button secondary tiny" data-action="reset-filter" type="button">${t('清除筛选', 'Clear filters')}</button></div></div>`}`;
}

function courseCard(course) {
  const inCompare = state.compare.includes(course.key);
  const planned = state.plan[course.key];
  const instructors = [...new Set(course.sections.map(section => instructorName(section.teacher)).filter(Boolean))].join(' · ');
  const coursePlaces = [...new Set(course.sections.map(section => venue(section.campus)).filter(Boolean))].join(' · ');
  const reviews = state.reviews.filter(review => review.code === course.key);
  return `<article class="course-card">
    <div class="card-top"><span class="code">${codeOf(course.code)}</span><span class="tag ${course.kind}">${kindName(course.kind)}</span></div>
    <h3 class="card-title"><a href="#/course/${codeOf(course.key)}">${esc(course.title)}</a></h3>
    <p class="card-teacher">${esc(instructors || coursePlaces || teacherPending())}</p>
    <div class="card-bottom"><span>${halfName(course.half, course.term)}
      · ${t(`${course.sections.length} 班`, `${course.sections.length} section${course.sections.length === 1 ? '' : 's'}`)}
      ${reviews.length ? ` · ${t(`${reviews.length} 条点评`, `${reviews.length} review${reviews.length === 1 ? '' : 's'}`)}` : ''}</span>
      <span class="actions">${planned ? `<a class="tag live" href="#/plan/${course.term}">${esc(planned)} ${t('已加入', 'planned')}</a>` : ''}
      <button type="button" class="button tiny ${inCompare ? 'selected' : 'secondary'}" data-action="compare-toggle" data-code="${codeOf(course.key)}"
        aria-pressed="${inCompare}" aria-label="${esc(`${course.code} ${termName(course.term)} ${inCompare ? t('移出对比', 'remove from comparison') : t('加入对比', 'add to comparison')}`)}">${inCompare ? t('已加入对比', 'Comparing') : t('对比', 'Compare')}</button></span></div>
  </article>`;
}

function sidebar() {
  const selectedTerm = state.filter.term === 'all' ? state.planTerm : state.filter.term;
  const planned = Object.keys(state.plan).filter(key => courseIndex.get(key)?.term === selectedTerm).length;
  return `<aside class="side-stack" aria-label="${t('选课信息', 'Enrollment information')}">
    <section class="panel side-dark"><h3>${t(`我的${termName(selectedTerm)}课表`, `My ${termName(selectedTerm)} plan`)}</h3>
      <p class="muted small">${planned ? t(`已加入 ${planned} 门课。打开课表查看时间和考试冲突。`, `${planned} course${planned === 1 ? '' : 's'} added. Open your plan to check class and exam clashes.`) :
        t('从课程详情加入班次，查看每周时间、特别安排和考试。', 'Add a section from a course page to see weekly meetings, special sessions, and exams.')}</p>
      <a class="button secondary tiny" href="#/plan/${selectedTerm}">${t('查看课表', 'View my plan')}</a>
    </section>
    <section class="panel"><h3>${t('选课规则', 'Enrollment rules')}</h3>
      <div class="rule-list">
        <div class="rule"><span class="rule-number">1</span><div><b>${t('每门必修选一个班次', 'One section per required course')}</b><span>${t('可在课表里替换同一门课的班次。', 'Replace a section by choosing another for the same course.')}</span></div></div>
        <div class="rule"><span class="rule-number">2</span><div>${selectedTerm === 'spring'
          ? `<b>${t('两门咨询课须搭配修读', 'Consulting electives are paired')}</b><span>${t('MGMT5984 须与 MGMT5985 同修，由任课教师审核录取。', 'Take MGMT5984 with MGMT5985. Enrollment is subject to instructor selection.')}</span>`
          : `<b>${t('秋季下半学期选两门选修', 'Two Fall second-half electives')}</b><span>${t('同一课号的两个班次只计为一门。', 'Two sections of the same course count as one course.')}</span>`}</div></div>
      </div>
    </section>
    <section class="panel"><h3>${t('上课地点', 'Teaching locations')}</h3>
      ${Object.entries(catalogData.locations).map(([id, place]) => `<div class="location"><span class="location-symbol" aria-hidden="true">⌖</span>
        <div><b>${esc(venue(id))}</b><span>${esc(place.address)}</span></div></div>`).join('')}
    </section>
  </aside>`;
}

function displayDate(iso) {
  if (!iso) return '';
  const day = new Date(`${iso.slice(0, 10)}T12:00:00+08:00`);
  return new Intl.DateTimeFormat(locales[state.lang].tag, { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' }).format(day);
}
function shortDate(iso) {
  const day = new Date(`${iso}T12:00:00+08:00`);
  return new Intl.DateTimeFormat(locales[state.lang].tag, { timeZone: 'Asia/Hong_Kong', month: 'short', day: 'numeric' }).format(day);
}
function eventName(kind) {
  if (kind === 'exam') return t('考试', 'Exam');
  if (kind === 'presentation') return t('汇报', 'Presentation');
  if (kind === 'class') return t('上课', 'Class');
  return t('实验', 'Lab');
}
function eventsHtml(events) {
  return (events || []).map(event => `<div class="event">
    <span class="tag ${['exam', 'presentation'].includes(event.kind) ? 'warn' : ''}">${eventName(event.kind)}</span>
    <strong>${esc(displayDate(event.date))} · ${esc(event.start)}–${esc(event.end)}</strong>${event.room ? `<span class="muted">${esc(t(event.room, event.roomEn || event.room))}</span>` : ''}
    ${event.note ? `<span class="muted">${esc(t(event.note, event.noteEn || event.note))}</span>` : ''}</div>`).join('');
}
function sectionTimes(section) {
  const meetings = section.meetings ?? (section.day ? [section] : []);
  if (!meetings.length) return `<span>${t('按下方日期上课', 'Classes on the dates below')}</span>`;
  return meetings.map(meeting => {
    const dateList = meeting.dates?.length
      ? `<details class="section-dates"><summary>${t(`查看 ${meeting.dates.length} 次上课日期`, `View ${meeting.dates.length} class dates`)}</summary>
         <ul>${meeting.dates.map(date => `<li><time datetime="${esc(date)}">${esc(shortDate(date))}</time></li>`).join('')}</ul></details>`
      : '';
    return `<div class="section-meeting"><span>${weekday(meeting.day)} · ${esc(meeting.start)}–${esc(meeting.end)}</span>${dateList}</div>`;
  }).join('');
}
function instructorName(teacher) {
  return catalogData.facultyProfiles[teacher]?.name || teacher;
}

function sectionCard(course, section) {
  const selected = state.plan[course.key] === section.id;
  return `<article class="section-card ${selected ? 'current' : ''}">
    <div class="section-meta"><div><div class="section-time"><span class="tag">${esc(section.id)}</span> ${sectionTimes(section)}</div>
      <p class="section-desc">${[instructorName(section.teacher) || teacherPending(), venue(section.campus), t(section.room, section.roomEn || section.room)].filter(Boolean).map(esc).join(' · ')}</p>
      ${section.firstDate && section.lastDate && !section.dates?.length ? `<p class="section-desc">${esc(displayDate(section.firstDate))} – ${esc(displayDate(section.lastDate))}</p>` : ''}</div>
      <button type="button" class="button tiny ${selected ? 'selected' : 'secondary'}" data-action="${selected ? 'plan-remove' : 'plan-add'}"
        data-code="${codeOf(course.key)}" data-section="${esc(section.id)}">${selected ? t('移出课表', 'Remove from plan') :
          state.plan[course.key] ? t('换成此班', 'Switch to this section') : t('加入课表', 'Add to plan')}</button></div>
    ${section.events?.length ? `<div class="section-events">${eventsHtml(section.events)}</div>` : ''}
    ${section.note ? `<p class="section-desc">${esc(t(section.note, section.noteEn || section.note))}</p>` : ''}
  </article>`;
}

function renderInstructors(sections) {
  const teachers = new Map();
  for (const { teacher, id } of sections) {
    if (!teacher) continue;
    if (!teachers.has(teacher)) teachers.set(teacher, []);
    teachers.get(teacher).push(id);
  }
  const showSections = teachers.size > 1 || sections.some(section => !section.teacher);
  const title = t('授课教师', 'Instructors');
  const profileLink = (href, label, name) => `<a class="faculty-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer"
    aria-label="${esc(`${name} · ${label}`)}">${esc(label)}</a>`;
  return `<aside class="faculty-panel" aria-labelledby="faculty-title">
    <h2 id="faculty-title">${title}</h2>
    ${teachers.size ? `<ul class="faculty-list">${[...teachers].map(([teacher, sectionIds]) => {
      const profile = catalogData.facultyProfiles[teacher];
      const name = instructorName(teacher);
      const officialLinks = [
        [profile?.bio, t('MSBA 官方简介', 'MSBA profile')],
        [profile?.departmentBio, t('港科大官方简介', 'HKUST profile')],
        [profile?.departmentListing, t('港科大教师名录', 'HKUST faculty directory')],
      ].filter(([href]) => href);
      return `<li>
        <div class="faculty-name">${esc(name)}</div>
        ${showSections ? `<p class="faculty-note">${t('班次', 'Sections')} · ${sectionIds.map(esc).join('、')}</p>` : ''}
        <div class="faculty-links">
          ${officialLinks.map(([href, label]) => profileLink(href, label, name)).join('')}
          ${profile?.linkedin ? profileLink(profile.linkedin, 'LinkedIn', name) :
            `<span class="faculty-note">${t('LinkedIn 待核实', 'LinkedIn unverified')}</span>`}
        </div>
      </li>`;
    }).join('')}</ul>` : `<p class="faculty-note">${t('本学期课表暂未列出授课教师。', 'This term’s schedule does not list the instructor yet.')}</p>
      <div class="faculty-links">${profileLink(catalogData.msbaFacultyDirectory, t('查看 MSBA 师资名录', 'MSBA faculty directory'), 'HKUST')}</div>`}
  </aside>`;
}

const reviewsForCourse = code => state.reviews.filter(review => review.code === code);
const reviewCount = count => t(`${count} 条点评`, `${count} review${count === 1 ? '' : 's'}`);
const averageRating = reviews => reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;

function ratingSummary(reviews) {
  let summary;
  if (state.reviewsStatus !== 'ready' || !reviews.length) {
    const message = state.reviewsStatus === 'loading' ? t('正在读取评分', 'Loading ratings') :
      state.reviewsStatus === 'error' ? t('评分暂时无法加载', 'Ratings unavailable') : t('暂无评分', 'No ratings yet');
    summary = `<div class="rating-empty"><span class="rating-empty-stars" aria-hidden="true">☆☆☆☆☆</span><strong>${message}</strong></div>`;
  } else {
    const average = averageRating(reviews);
    const counts = [0, 0, 0, 0, 0, 0];
    for (const review of reviews) counts[review.rating] += 1;
    summary = `<div class="rating-tally">
      <span class="rating-average">${average.toFixed(1)}<small> / 5</small></span>
      <span class="rating-result"><span class="rating" aria-hidden="true">${star(Math.round(average))}</span><span>${reviewCount(reviews.length)}</span></span>
    </div>
    <ul class="rating-distribution" aria-label="${t('星级分布', 'Rating distribution')}">
      ${ratingLevels.map(level => `<li><span>${t(`${level} 星`, `${level} star${level === 1 ? '' : 's'}`)}</span>
        <progress value="${counts[level]}" max="${reviews.length}" aria-hidden="true"></progress><span>${reviewCount(counts[level])}</span></li>`).join('')}
    </ul>`;
  }
  return `<section class="panel course-rating" aria-labelledby="course-rating-title"><h2 id="course-rating-title">${t('课程评分', 'Course rating')}</h2>${summary}</section>`;
}

function courseOverview(course) {
  const paired = (course.requiresTogether || []).map(code => catalogData.courses.find(item => item.code === code && item.term === course.term)).filter(Boolean);
  const prerequisites = (course.prerequisites || []).filter(code => !course.requiresTogether?.includes(code));
  const description = t(course.description, course.descriptionEn || course.description);
  const courseNote = t(course.note, course.noteEn || course.note);
  return `<section class="panel course-overview" aria-labelledby="course-overview-title">
    <h2 id="course-overview-title">${t('课程简介', 'Course description')}</h2>
    <p class="muted">${esc(description)}</p>
    ${course.descriptionSource ? `<a class="text-link small" href="${esc(course.descriptionSource)}" target="_blank" rel="noopener noreferrer">${t('查看官方课程介绍', 'Official course description')}</a>` :
      `<p class="muted small">${t('来源 · 2026–27 春季开课清单', 'Source · Spring 2026–27 course offering list')}</p>`}
    ${prerequisites.length ? `<p class="small muted course-prerequisites">${t('先修课', 'Prerequisites')} · ${prerequisites.map(code => {
      const match = catalogData.courses.find(item => item.code === code);
      return match ? `<a class="text-link" href="#/course/${codeOf(match.key)}">${codeOf(code)}</a>` : codeOf(code);
    }).join(' · ')}</p>` : ''}
    ${courseNote || paired.length ? `<div class="course-note">${courseNote ? `<p>${esc(courseNote)}</p>` : ''}
      ${paired.map(item => `<a class="text-link" href="#/course/${codeOf(item.key)}">${t('查看同修课程', 'View paired course')} · ${codeOf(item.code)}</a>`).join('')}</div>` : ''}
  </section>`;
}

function detailSidebar(course) {
  const otherTerms = catalogData.courses.filter(item => item.code === course.code && item.term !== course.term);
  const related = catalogData.courses.filter(item => item.key !== course.key && item.term === course.term && item.half === course.half);
  return `<div class="detail-sidebar">
    ${renderInstructors(course.sections)}
    ${otherTerms.length ? `<section class="panel detail-offerings"><h2>${t('这门课的其他学期', 'This course in other terms')}</h2>
      ${otherTerms.map(item => {
        const teachers = [...new Set(item.sections.map(section => instructorName(section.teacher)).filter(Boolean))];
        const reviews = reviewsForCourse(item.key);
        return `<a class="offering-link" href="#/course/${codeOf(item.key)}">
          <span class="offering-meta"><strong>${halfName(item.half, item.term)}</strong>${teachers.length ? `<span>${esc(teachers.join(' · '))}</span>` : ''}</span>
          ${state.reviewsStatus === 'ready' ? `<span class="offering-score">${reviews.length ? `<strong>${averageRating(reviews).toFixed(1)} / 5</strong>` : ''}<span>${reviewCount(reviews.length)}</span></span>` : ''}
        </a>`;
      }).join('')}</section>` : ''}
    ${related.length ? `<details class="panel detail-related"><summary>${t('同半学期课程', 'Other courses in this half')}</summary>
      ${related.map(item => `<div class="location"><div><a href="#/course/${codeOf(item.key)}"><b>${esc(item.title)}</b></a>
        <span class="code">${codeOf(item.code)} · ${kindName(item.kind)}</span></div></div>`).join('')}</details>` : ''}
  </div>`;
}

function courseDetail(course) {
  const comparing = state.compare.includes(course.key);
  const reviews = reviewsForCourse(course.key);
  const myReview = reviews.some(review => review.mine);
  const hasReviews = state.reviewsStatus === 'ready' && reviews.length > 0;
  const writeLabel = myReview ? t('编辑我的点评', 'Edit my review') :
    state.reviewsStatus === 'ready' && !reviews.length ? t('写第一条点评', 'Write the first review') : t('写点评', 'Write a review');
  return `<div class="breadcrumb"><a class="text-link" href="#/courses/${course.term}">${t('返回课程目录', 'Back to catalog')}</a></div>
    <div class="course-detail">
      <header class="detail-head">
        <div class="detail-title">
          <div class="detail-tags"><span class="code">${codeOf(course.code)}</span><span class="tag ${course.kind}">${kindName(course.kind)}</span>
            <span class="tag">${halfName(course.half, course.term)}</span>
            <span class="tag">${course.credits ? t(`${course.credits} 学分`, `${course.credits} credits`) : t('学分待确认', 'Credits pending')}</span>
            ${course.format === 'intensive' ? `<span class="tag live">${t('集中授课', 'Intensive')}</span>` : ''}</div>
          <h1>${esc(course.title)}</h1>
        </div>
        <div class="actions detail-actions">
          <button type="button" class="button" data-action="jump-to-course-panel" data-value="course-sections">${t('查看班次与考试', 'View sections and exams')} <span aria-hidden="true">↓</span></button>
          <button type="button" class="button ${comparing ? 'selected' : 'secondary'}" data-action="compare-toggle" data-code="${codeOf(course.key)}" aria-pressed="${comparing}">${comparing ? t('已加入对比', 'Added to comparison') : t('加入对比', 'Add to comparison')}</button>
          <button type="button" class="button ghost" data-action="copy-course" data-code="${codeOf(course.key)}">${t('复制课程链接', 'Copy course link')}</button>
        </div>
      </header>
      <div class="detail-summary">${courseOverview(course)}${ratingSummary(reviews)}</div>
      ${detailSidebar(course)}
      <section class="panel course-review-panel" id="course-reviews" aria-labelledby="course-reviews-title">
        <div class="section-head"><div><h2 id="course-reviews-title">${t('同学点评', 'Student reviews')}</h2>
          ${hasReviews ? `<p class="muted small">${reviewCount(reviews.length)}</p>` : ''}</div>
          <button type="button" class="button secondary tiny" data-action="write-review" data-code="${codeOf(course.key)}">${writeLabel}</button></div>
        <div class="detail-review-body" id="course-review-body">${courseReviewsBody(course, reviews)}</div>
      </section>
      <section class="panel course-sections" id="course-sections" aria-labelledby="course-sections-title" tabindex="-1">
        <div class="section-head"><div><h2 id="course-sections-title">${t('班次与考试', 'Sections and exams')}</h2>
          <p class="muted small">${t('香港时间 · 每门课在课表中保留一个班次', 'Hong Kong time · One section per course in your plan')}</p></div></div>
        <div class="section-list">${course.sections.map(section => sectionCard(course, section)).join('')}</div>
      </section>
    </div>`;
}

function empty(title, detail, action = '') {
  return `<div class="empty"><strong>${title}</strong>${detail}${action ? `<div>${action}</div>` : ''}</div>`;
}
function retryButton() {
  return `<button class="button secondary tiny" type="button" data-action="retry-reviews">${t('重试', 'Try again')}</button>`;
}
function reviewsList(reviews, code = '', inCourse = false) {
  if (state.reviewsStatus === 'loading') return empty(t('正在读取点评', 'Loading reviews'), '');
  if (state.reviewsStatus === 'error') return empty(t('点评暂时无法加载', 'Reviews could not load'), '', retryButton());
  if (!reviews.length) return empty(t('还没有同学点评', 'No student reviews yet'),
    t('上过这门课的话，欢迎分享实际工作量、考核和项目体验。', 'If you took a class, share what the workload, assessments, and projects were like.'),
    inCourse ? '' : `<button class="button secondary tiny" type="button" data-action="write-review" data-code="${codeOf(code)}">${t('写第一条点评', 'Write the first review')}</button>`);
  return `<div class="review-list">${reviews.map(review => reviewCard(review, inCourse)).join('')}</div>`;
}

function reviewCard(review, inCourse = false) {
  const course = courseIndex.get(review.code);
  const label = t('匿名同学', 'Anonymous student');
  const ratingLabel = t(`${review.rating} 星（共 5 星）`, `${review.rating} out of 5 stars`);
  return `<article class="review panel" id="review-${esc(review.id)}">
    <div class="review-top">${inCourse ? `<strong>${label}</strong>` : `<a class="code" href="#/course/${codeOf(review.code)}">${codeOf(course?.code || review.code)} · ${esc(course?.title || '')}</a>`}
      <time datetime="${esc(review.createdAt)}">${esc(displayDate(review.createdAt))}</time></div>
    <div class="review-top">
      <span class="rating" aria-label="${esc(ratingLabel)}">${star(review.rating)}</span>${inCourse ? '' : `<span>${label}</span>`}
      ${review.mine ? `<span class="tag live">${t('我的点评', 'My review')}</span>` : ''}
      ${review.updatedAt ? `<span>${t('已编辑', 'Edited')}</span>` : ''}
      ${course ? `<span class="tag">${termName(course.term)}</span>` : ''}
      ${review.section ? `<span class="tag">${esc(review.section)}</span>` : ''}
      ${review.grade ? `<span class="tag">${t('成绩', 'Grade')} · ${esc(review.grade)}</span>` : ''}
      ${review.workload != null ? `<span class="tag">${t(`每周 ${review.workload} 小时`, `${review.workload} h/week`)}</span>` : ''}
      ${review.difficulty != null ? `<span class="tag">${t(`难度 ${review.difficulty}/5`, `Difficulty ${review.difficulty}/5`)}</span>` : ''}
      ${assessments[review.assessment] ? `<span class="tag">${t(...assessments[review.assessment])}</span>` : ''}
    </div>
    <div class="review-markdown">${reviewEditorViews.renderReviewMarkdown(review.body, esc)}</div>
    <div class="actions">
      ${review.mine ? `<button class="button secondary tiny" data-action="edit-review" data-id="${esc(review.id)}">${t('编辑', 'Edit')}</button>
        <button class="button ghost tiny" data-action="delete-review" data-id="${esc(review.id)}">${t('删除', 'Delete')}</button>` :
        `<button class="button ghost tiny" data-action="report-review" data-id="${esc(review.id)}">${t('举报', 'Report')}</button>`}
    </div>
  </article>`;
}

function sortReviews(reviews, sort) {
  return [...reviews].sort((a, b) => (sort === 'rating' ? b.rating - a.rating : 0) || b.createdAt.localeCompare(a.createdAt));
}

function courseReviewsBody(course, reviews) {
  if (state.reviewsStatus !== 'ready' || !reviews.length) return reviewsList(reviews, course.key, true);
  const filters = state.detailReviewFilters.get(course.key) || {};
  const rating = filters.rating || 'all';
  const sections = course.sections.filter(section => reviews.some(review => review.section === section.id));
  const section = sections.some(item => item.id === filters.section) ? filters.section : 'all';
  const sort = filters.sort || 'new';
  const matches = sortReviews(reviews.filter(review => (rating === 'all' || Number(rating) === review.rating) &&
    (section === 'all' || section === review.section)), sort);
  return `<div class="detail-review-tools">
    <select id="detail-review-rating" aria-label="${t('按星级筛选点评', 'Filter reviews by rating')}">
      <option value="all">${t('全部评分', 'All ratings')}</option>
      ${ratingLevels.map(level => `<option value="${level}" ${Number(rating) === level ? 'selected' : ''}>${t(`${level} 星`, `${level} star${level === 1 ? '' : 's'}`)}</option>`).join('')}
    </select>
    ${sections.length ? `<select id="detail-review-section" aria-label="${t('按班次筛选点评', 'Filter reviews by section')}">
      <option value="all">${t('全部班次', 'All sections')}</option>
      ${sections.map(item => `<option value="${esc(item.id)}" ${section === item.id ? 'selected' : ''}>${esc(item.id)}</option>`).join('')}
    </select>` : ''}
    <select id="detail-review-sort" aria-label="${t('点评排序', 'Sort reviews')}">
      <option value="new">${t('最新', 'Newest')}</option>
      <option value="rating" ${sort === 'rating' ? 'selected' : ''}>${t('评分最高', 'Highest rated')}</option>
    </select>
  </div>
  ${matches.length ? reviewsList(matches, course.key, true) : empty(t('没有符合条件的点评', 'No reviews match these filters'), '',
    `<button type="button" class="button secondary tiny" data-action="clear-detail-review-filters" data-code="${codeOf(course.key)}">${t('清除筛选', 'Clear filters')}</button>`)} `;
}

function updateCourseReviewBody(course, focusId) {
  const body = document.getElementById('course-review-body');
  if (!body) return;
  body.innerHTML = courseReviewsBody(course, reviewsForCourse(course.key));
  document.getElementById(focusId)?.focus({ preventScroll: true });
}

function community() {
  const list = state.reviews.filter(review => state.reviewFilter.code === 'all' || review.code === state.reviewFilter.code);
  const reviews = sortReviews(list, state.reviewFilter.sort);
  return `<section class="page-intro"><span class="eyebrow">2026–27 · FULL-TIME</span>
    <div class="section-head"><div><h1>${t('同学点评', 'Student reviews')}</h1>
      <p>${isOffline ? t('离线版的点评只保存在这个浏览器。', 'Reviews in this offline edition stay in this browser.') :
        t('看看同学怎么评价这门课的工作量、考核和项目。', 'Read classmates’ experiences with workload, assessments, and group projects.')}</p></div>
      <button class="button" data-action="write-review">${t('写点评', 'Write a review')}</button></div></section>
    <div class="reviews-tools">
      <select id="review-course" aria-label="${t('筛选点评课程', 'Filter reviews by course')}">
        <option value="all">${t('全部课程', 'All courses')}</option>${courseOptionGroups(state.reviewFilter.code)}
      </select>
      <select id="review-sort" aria-label="${t('点评排序', 'Sort reviews')}">
        <option value="new" ${state.reviewFilter.sort === 'new' ? 'selected' : ''}>${t('最新', 'Newest')}</option>
        <option value="rating" ${state.reviewFilter.sort === 'rating' ? 'selected' : ''}>${t('评分最高', 'Highest rated')}</option>
      </select>
    </div>
    ${reviewsList(reviews, state.reviewFilter.code === 'all' ? '' : state.reviewFilter.code)}`;
}

function reviewPermalink(id) {
  const review = state.reviews.find(item => item.id.toUpperCase() === id);
  const content = review || state.reviewsStatus !== 'ready'
    ? reviewsList(review ? [review] : [])
    : empty(t('找不到这条点评', 'Review not found'), '');
  return `<section><div class="page-intro"><a class="text-link" href="#/reviews">← ${t('全部点评', 'All reviews')}</a>
    <h1>${t('同学点评', 'Student review')}</h1></div>${content}</section>`;
}

function searchPage({ id, params }) {
  return globalSearchViews.renderGlobalSearchPage({
    t, esc, query: params.get('q') || '', type: id.toLowerCase(), courses: catalogData.courses,
    facultyProfiles: catalogData.facultyProfiles, reviews: state.reviews,
    reviewsStatus: state.reviewsStatus, normalize: normalizeSearch,
    reviewHref: review => `#/reviews/${encodeURIComponent(review.id)}`,
  });
}

function sources() {
  return `<section class="page-intro"><span class="eyebrow">MSBA COURSEBOOK</span><h1>${t('数据来源与社区规则', 'Sources and community guidelines')}</h1></section>
    <div class="sources">
      <section class="panel"><h2>${t('课程与课表', 'Courses and schedules')}</h2>
        <p>${t('范围是港科大 MSBA 2026–27 全日制一年级的秋季和春季。秋季依据选课截图和校方课表，春季依据项目发布的 2026 年 10 月 27 日版课程名单。站内时间均为香港时间。', 'Scope: HKUST MSBA Full-time Year 1, Fall and Spring 2026–27. The Fall data use the selection screenshots and university timetable. The Spring data use the program’s offering list dated 27 October 2026. All times are Hong Kong time.')}</p>
        <ul>${catalogData.catalogNotes.map(note => `<li>${esc(typeof note === 'string' ? t(note, note) : t(note.zh, note.en))}</li>`).join('')}</ul>
        <p><a class="text-link" href="https://w5.ab.ust.hk/wcq/cgi-bin/2610/subject/ISOM" target="_blank" rel="noopener">${t('学校秋季 ISOM 课表', 'University Fall ISOM schedule')}</a>
        · <a class="text-link" href="https://w5.ab.ust.hk/wcq/cgi-bin/2610/subject/MGMT" target="_blank" rel="noopener">${t('学校秋季 MGMT 课表', 'University Fall MGMT schedule')}</a>
        · <a class="text-link" href="${catalogData.catalogSources.programCatalog}" target="_blank" rel="noopener">${t('项目课程目录', 'Program catalog')}</a>
        · <a class="text-link" href="${catalogData.catalogSources.curriculum}" target="_blank" rel="noopener">${t('MSBA 课程介绍', 'MSBA course descriptions')}</a></p>
        <p>${t('封面照片', 'Cover photo')} · <a class="text-link" href="https://commons.wikimedia.org/wiki/File:2018-HKUST-BS-105_R.jpg" target="_blank" rel="noopener noreferrer">HKUST Commteam</a>
        · <a class="text-link" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
        · ${t('已缩放并按屏幕裁切', 'Resized and cropped to fit')}</p>
      </section>
      <section class="panel"><h2>${t('点评怎么写', 'Writing a review')}</h2>
        <p>${t('请点评亲自上过的课，尽量写具体课堂、作业、考试或组队经历。点评以匿名方式展示，选填的成绩也会随点评显示。请避免在正文透露姓名或学号。', 'Review courses you attended and describe specific experiences with classes, assignments, exams, or group work. Reviews appear anonymously, along with any grade you choose to include. Keep names and student IDs out of the review.')}</p>
        <p>${isOffline ? t('离线版的点评可在当前浏览器编辑或删除。', 'You can edit or delete offline reviews in this browser.') :
          t('使用港科大学生邮箱登录后，可以发表、编辑、删除自己的点评或举报问题。旧点评可在原浏览器登录后绑定到你的账户。邮箱、专属 ID 和显示名称只在账户中查看。', 'Sign in with your HKUST student email to post, edit or delete your own reviews, or report a review. You can link earlier reviews from their original browser after signing in. Your email, unique ID and display name are visible in your account.')}</p>
      </section>
      <section class="panel"><h2>${t('课表怎么保存', 'Saving your plan')}</h2>
        <p>${t('排课和对比保存在当前浏览器。实际选课、地点和考试以学校系统和最新课程通知为准。', 'Plans and comparisons are saved in this browser. Refer to the university system and latest course notices for official enrollment, locations, and exams.')}</p>
      </section>
    </div>`;
}

function renderCompareBar(page) {
  compareBar.innerHTML = !state.compare.length || page === 'compare' ? '' :
    `<aside class="compare-bar" aria-label="${t('对比栏', 'Comparison tray')}"><div><strong>${t(`已选 ${state.compare.length} / 3 门课`, `${state.compare.length} / 3 courses selected`)}</strong>
    <div class="small">${state.compare.map(key => {
      const course = courseIndex.get(key);
      return `${codeOf(course.code)} ${termName(course.term)}`;
    }).join(' · ')}</div></div>
    <span class="actions"><button class="button secondary tiny" data-action="compare-clear">${t('清空', 'Clear')}</button>
    <a class="button tiny" href="#/compare">${t('查看对比', 'Compare courses')}</a></span></aside>`;
}

function renderPublicPage({ page, params }) {
  main.classList.remove('auth-shell');
  header.innerHTML = renderPublicHeader({ t, mark, languageSelect: languageSelect(), page });
  compareBar.innerHTML = '';
  footer.hidden = false;
  footer.innerHTML = `<div class="shell footer-row"><span><strong>MSBA Coursebook</strong> · ${t('港科大 MSBA 学生自建导览', 'A student-run guide to HKUST MSBA')}</span>
    <span class="footer-links"><a href="https://commons.wikimedia.org/wiki/File:2018-HKUST-BS-105_R.jpg" target="_blank" rel="noopener">${t('封面照片', 'Cover photo')} · HKUST Commteam</a>
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a></span></div>`;
  const archivePage = page === 'archive';
  document.title = `${archivePage ? t('往届课表', 'Past timetables') : t('港科大 MSBA 入学导览', 'HKUST MSBA incoming student guide')} · MSBA Coursebook`;
  main.innerHTML = archivePage ? renderPublicArchive({
    t, esc, archive: publicArchive, year: params.get('year'), term: params.get('term'), half: params.get('half'), venue, weekday,
  }) : renderPublicGuide({ t, isOffline });
}

function render({ navigate = false } = {}) {
  document.documentElement.lang = locales[state.lang].tag;
  document.querySelector('.skip-link').textContent = t('跳到主要内容', 'Skip to content');
  const route = targetRoute();
  const { page, id } = route;
  if (isPublicPage(page)) {
    renderPublicPage(route);
    if (navigate) focusNewPage();
    return;
  }
  if (signInRequired() || !catalogData || ['loading', 'error'].includes(state.auth.status)) {
    renderSignIn();
    if (navigate) focusNewPage();
    return;
  }
  main.classList.remove('auth-shell');
  footer.hidden = false;
  renderHeader(page === 'course' ? 'courses' : isReviewEditor(page) ? 'reviews' : page);
  renderCompareBar(page);
  let content;
  if (page === 'community') content = communityHome();
  else if (page === 'courses') content = catalog(false);
  else if (page === 'course' && courseIndex.has(id)) content = courseDetail(courseIndex.get(id));
  else if (page === 'plan') content = planningViews.renderPlanner({ plan: state.plan, lang: state.lang, term: state.planTerm });
  else if (page === 'compare') content = planningViews.renderCompare({ compare: state.compare, lang: state.lang, reviews: state.reviews });
  else if (page === 'reviews') content = id ? reviewPermalink(id) : community();
  else if (isReviewEditor(page)) content = reviewEditorPage(route);
  else if (page === 'search') content = searchPage(route);
  else if (page === 'sources') content = sources();
  else content = empty(t('找不到这个页面', 'Page not found'), t('回到目录继续查课。', 'Go back to the catalog to browse courses.'), `<a class="button" href="#/courses">${t('课程目录', 'Courses')}</a>`);
  main.innerHTML = content;
  document.title = page === 'course' && courseIndex.has(id) ? `${courseIndex.get(id).title} · MSBA Coursebook` :
    `MSBA Coursebook · ${t('港科大选课社区', 'HKUST course community')}`;
  if (navigate) focusNewPage();
}

function focusNewPage() {
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}

function updateCourseResults() {
  const results = document.querySelector('#course-results');
  if (results) results.innerHTML = renderCourseResults();
}

let toastTimer;
function notify(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
}

async function api(path, { method = 'GET', data } = {}) {
  if (isOffline) return offlineReviews(path, { method, data });
  const response = await fetch(path, {
    method,
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  if (response.status === 204) return {};
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'Request failed');
    error.code = result.code;
    error.status = response.status;
    throw error;
  }
  return result;
}

let reviewRequest = 0;
async function refreshReviews({ renderPage = true } = {}) {
  if (signInRequired()) return;
  const request = ++reviewRequest;
  try {
    const { reviews } = await api('/api/reviews');
    if (!Array.isArray(reviews)) throw new Error('Missing reviews');
    if (request !== reviewRequest) return;
    state.reviews = reviews;
    state.reviewsStatus = 'ready';
  } catch (error) {
    if (request !== reviewRequest) return;
    if (!isOffline && error.status === 401) {
      resetSignIn();
      return;
    }
    state.reviewsStatus = 'error';
  }
  if (!renderPage || isPublicPage() || document.getElementById('review-form')) return;
  const searchResults = document.getElementById('global-search-results');
  if (searchResults && targetRoute().id === 'REVIEWS') {
    const fragment = document.createElement('template');
    fragment.innerHTML = searchPage(targetRoute());
    searchResults.replaceWith(fragment.content.querySelector('#global-search-results'));
  } else if ((!modal.open || modal.querySelector('#global-search-form')) &&
      document.activeElement?.id !== 'course-search' && targetRoute().page !== 'search') {
    render();
  }
}

function dialogFrame(title, inner) {
  const close = `<button class="button ghost tiny" data-action="close-modal" type="button" aria-label="${t('关闭', 'Close')}">×</button>`;
  modal.innerHTML = `<div class="dialog-box">
    <div class="dialog-head"><h2 id="modal-title">${title}</h2>${close}</div>${inner}</div>`;
  if (!modal.open) modal.showModal();
}


let accountFlow = null;
let accountSessionRequest = null;
let accountHandlePending = false;

function newAccountFlow(intent = null) {
  return { email: '', prefix: '', step: 'email', registrationToken: '', intent, bindResult: null };
}

function renderSignInFrame(title, body, focusId) {
  if (signInRequired() && modal.open) modal.close();
  document.documentElement.lang = locales[state.lang].tag;
  document.title = `${t('登录', 'Sign in')} · MSBA Coursebook`;
  document.querySelector('.skip-link').textContent = t('跳到主要内容', 'Skip to content');
  header.innerHTML = renderPublicHeader({ t, mark, languageSelect: languageSelect(), page: 'community' });
  footer.hidden = true;
  footer.innerHTML = '';
  compareBar.innerHTML = '';
  main.classList.add('auth-shell');
  main.innerHTML = `<section class="auth-card account-dialog" aria-labelledby="auth-title" data-auth-screen>
    <h1 id="auth-title">${title}</h1>
    ${body}
    ${signInRequired() ? `<div class="auth-information">
      <p>${t('学生自建社区，面向港科大 MSBA 同学。本站独立提供邮箱验证码登录，无需学校账号密码。', 'A student-run community for HKUST MSBA students. Coursebook signs you in with an email code. Your university password is never requested.')}</p>
      <p>${t('验证码仅核实你能使用该邮箱。个人资料仅在自己的账户内显示，点评以匿名方式展示。', 'The code verifies access to your mailbox. Profile details are visible in your own account, and reviews appear anonymously.')}</p>
    </div>` : ''}
  </section>`;
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

function renderSignIn() {
  if (state.auth.status === 'error' || state.auth.status === 'content-error') {
    renderSignInFrame(t('暂时无法打开选课社区', 'Coursebook could not load'),
      `<div class="form-actions"><button class="button" type="button" data-action="account-retry-session">${t('重试', 'Try again')}</button></div>`);
    return;
  }
  if (['idle', 'loading'].includes(state.auth.status) || state.auth.account) {
    renderSignInFrame(t('港科大 MSBA 选课社区', 'HKUST MSBA Coursebook'),
      `<p class="muted" role="status">${t('正在检查登录状态…', 'Checking your sign-in status…')}</p>`);
    return;
  }
  if (!state.auth.enabled) {
    renderSignInFrame(t('邮箱登录暂不可用', 'Email sign-in is unavailable'),
      `<div class="form-actions"><button class="button" type="button" data-action="account-retry-session">${t('重试', 'Try again')}</button></div>`);
    return;
  }
  accountFlow ??= newAccountFlow();
  if (accountFlow.step === 'code') showAuthCode(accountFlow, false, false);
  else if (accountFlow.step === 'register') showAuthRegistration(accountFlow, false);
  else showAuthEmail(accountFlow, false);
}

function clearSessionReviews() {
  state.reviews = [];
  state.reviewsStatus = 'loading';
  reviewRequest++;
}

function resetSignIn(intent = null) {
  if (modal.open) modal.close();
  state.auth.account = null;
  state.auth.legacyReviews = 0;
  clearSessionReviews();
  accountFlow = newAccountFlow(intent);
  if (!isPublicPage()) render();
}

function updateAccountButton() {
  const button = document.getElementById('header-account');
  if (!button) return;
  const label = accountButtonLabel();
  button.setAttribute('aria-label', label);
  button.querySelector('.header-account-label').textContent = label;
}

function loadAccountSession() {
  if (isOffline || accountSessionRequest) return accountSessionRequest;
  accountSessionRequest = api('/api/auth/session').then(({ account, legacyReviews, enabled }) => {
    state.auth = { status: 'ready', account: account ?? null, enabled: Boolean(enabled), legacyReviews: Number(legacyReviews) || 0 };
    updateAccountButton();
  }).catch(() => {
    state.auth.status = 'error';
  }).finally(() => {
    accountSessionRequest = null;
  });
  return accountSessionRequest;
}

async function initializeSession({ navigate = false } = {}) {
  if (state.auth.status === 'loading') return;
  const previousEmail = state.auth.account?.email;
  state.auth.status = 'loading';
  render({ navigate });
  await loadAccountSession();
  if (previousEmail !== state.auth.account?.email) clearSessionReviews();
  if (state.auth.account && !catalogData) {
    try {
      await loadCoursebook();
    } catch {
      state.auth.status = 'content-error';
    }
  }
  if (!isPublicPage()) render({ navigate });
  if (state.auth.account && catalogData) void refreshReviews();
}

function accountDialog(title, body, focusId) {
  if (signInRequired()) {
    renderSignInFrame(title, body, focusId);
    return;
  }
  dialogFrame(title, `<div class="account-dialog">${body}</div>`);
  const target = focusId ? document.getElementById(focusId) : modal.querySelector('[data-action="close-modal"]');
  target?.focus();
}

function accountFormError() {
  return '<p class="form-error" role="alert" hidden></p>';
}

function currentAccountFlow(flow, form) {
  return accountFlow === flow && (modal.open || signInRequired()) && (!form || form.isConnected);
}

function showAuthEmail(flow, focus = true) {
  flow.step = 'email';
  accountDialog(t('用港科大邮箱登录', 'Sign in with HKUST email'),
    `<p class="muted" id="account-email-help">${t('只需填写邮箱前缀，即可接收一次性验证码。', 'Enter the part before @ to receive a one-time code.')}</p>
    <form id="account-email-form" class="account-form">
      <label class="field" for="account-email">${t('邮箱前缀', 'Email prefix')}</label>
      <div class="email-prefix-field" dir="ltr">
        <input id="account-email" name="email" type="text" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="80" placeholder="name" required aria-describedby="account-email-help account-email-suffix" value="${esc(flow.prefix || flow.email.slice(0, -emailSuffix.length))}">
        <span id="account-email-suffix">${emailSuffix}</span>
      </div>
      ${accountFormError()}
      <div class="form-actions"><button class="button" type="submit">${t('发送验证码', 'Send code')}</button></div>
    </form>`, focus ? 'account-email' : null);
}

function showAuthCode(flow, resent = false, focus = true) {
  if (resent) flow.code = '';
  flow.step = 'code';
  accountDialog(t('验证邮箱', 'Verify your email'),
    `<p class="muted">${t('输入发送到下列邮箱的六位验证码。', 'Enter the six-digit code sent to this address.')}</p>
    <p class="account-email-line" dir="ltr">${esc(flow.email)}</p>
    ${resent ? `<p class="account-feedback" role="status">${t('验证码已重新发送。', 'A new code was sent.')}</p>` : ''}
    <form id="account-code-form" class="account-form">
      <label class="field" for="account-code">${t('验证码', 'Verification code')}</label>
      <input id="account-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required value="${esc(flow.code)}">
      ${accountFormError()}
      <div class="form-actions">
        <button class="button ghost" type="button" data-action="account-change-email">${t('更换邮箱', 'Change email')}</button>
        <button class="button" type="submit">${t('验证', 'Verify')}</button>
        <button class="button secondary" type="submit" value="resend" formnovalidate>${t('重发验证码', 'Resend code')}</button>
      </div>
    </form>`, focus ? 'account-code' : null);
}

function accountHandleField(handle = '') {
  return `<label class="field" for="account-handle">${t('专属 ID', 'Unique ID')}</label>
    <input id="account-handle" name="handle" type="text" value="${esc(handle)}" autocomplete="username" autocapitalize="none" spellcheck="false" dir="auto" aria-describedby="account-handle-help" required>
    <p id="account-handle-help" class="muted small">${t('最多 40 个字符，例如 2026、Amy 或小林。', 'Use up to 40 characters, such as 2026, Amy, or 小林.')}</p>`;
}

function showAuthRegistration(flow, focus = true) {
  flow.step = 'register';
  accountDialog(t('设置你的账户', 'Set up your account'),
    `<p class="muted">${t('选择一个专属 ID。邮箱、专属 ID 和显示名称只在你的账户中查看，点评会匿名显示。', 'Choose a unique ID for your account. Your email, unique ID and display name stay in your account. Reviews appear anonymously.')}</p>
    <p class="account-email-line" dir="ltr">${esc(flow.email)}</p>
    <form id="account-register-form" class="account-form">
      ${accountHandleField(flow.handle)}
      <label class="field" for="account-display-name">${t('显示名称（选填）', 'Display name (optional)')}</label>
      <input id="account-display-name" name="displayName" type="text" autocomplete="off" maxlength="80" aria-describedby="account-display-name-help" value="${esc(flow.displayName)}">
      <p id="account-display-name-help" class="muted small">${t('最多 40 个字符。', 'Up to 40 characters.')}</p>
      ${accountFormError()}
      <div class="form-actions">
        <button class="button ghost" type="button" data-action="account-change-email">${t('重新验证邮箱', 'Verify email again')}</button>
        <button class="button" type="submit">${t('创建账户', 'Create account')}</button>
      </div>
    </form>`, focus ? 'account-handle' : null);
}

function bindingSummary(result) {
  const bound = Number(result.bound) || 0;
  const skipped = Number(result.skipped) || 0;
  return t(`已绑定 ${bound} 条点评，跳过 ${skipped} 条。`, `${bound} ${bound === 1 ? 'review' : 'reviews'} linked, ${skipped} skipped.`);
}

function showAccountProfile(flow, focusId) {
  const { account, legacyReviews } = state.auth;
  if (!account) return showAccountEntry(flow);
  accountDialog(t('我的账户', 'My account'),
    `<dl class="account-details">
      <div><dt>${t('港科大学生邮箱', 'HKUST student email')}</dt><dd dir="ltr">${esc(account.email)}</dd></div>
      <div><dt>${t('专属 ID', 'Unique ID')}</dt><dd class="account-id-row">
        <span class="code" dir="auto">${esc(account.handle)}</span>
        <button class="button ghost tiny" id="account-edit-handle" type="button" data-action="account-edit-handle" ${accountHandlePending ? 'disabled' : ''}>${t('更改 ID', 'Change ID')}</button>
      </dd></div>
      ${account.displayName ? `<div><dt>${t('显示名称', 'Display name')}</dt><dd dir="auto">${esc(account.displayName)}</dd></div>` : ''}
    </dl>
    ${flow.bindResult ? `<div class="account-feedback" role="status">${bindingSummary(flow.bindResult)}
      ${flow.bindResult.skipped ? `<p>${t('跳过的旧点评仍保持原状。', 'Skipped reviews stay as they were.')}</p>` : ''}</div>` : ''}
    ${legacyReviews ? `<section class="account-legacy">
      <h3>${t('绑定旧点评', 'Link earlier reviews')}</h3>
      <p class="muted">${t(`当前浏览器有 ${legacyReviews} 条旧点评。绑定后可以通过此账户管理。`, `This browser has ${legacyReviews} earlier ${legacyReviews === 1 ? 'review' : 'reviews'}. Link them to manage them with this account.`)}</p>
      <button class="button secondary" type="button" data-action="account-prepare-bind">${t('查看绑定选项', 'Review linking options')}</button>
    </section>` : ''}
    <form id="account-logout-form" class="account-form account-logout">
      ${accountFormError()}
      <div class="form-actions"><button class="button secondary" type="submit">${t('退出登录', 'Sign out')}</button></div>
    </form>`, focusId);
}

function showAccountHandle(flow, draft) {
  const { account } = state.auth;
  if (!account) return showAccountEntry(flow);
  accountDialog(t('更改专属 ID', 'Change your unique ID'),
    `<form id="account-handle-form" class="account-form">
      ${accountHandleField(draft ?? account.handle)}
      ${accountFormError()}
      <div class="form-actions">
        <button class="button secondary" type="button" data-action="account-cancel-handle">${t('取消', 'Cancel')}</button>
        <button class="button" type="submit">${t('保存修改', 'Save changes')}</button>
      </div>
    </form>`, 'account-handle');
}

function showAccountBinding(flow) {
  if (!state.auth.account || !state.auth.legacyReviews) return showAccountEntry(flow);
  const count = state.auth.legacyReviews;
  accountDialog(t('确认绑定旧点评？', 'Link your earlier reviews?'),
    `<p class="muted">${t(`将检查当前浏览器中的 ${count} 条旧点评。可绑定的点评会转到当前账户，公开显示仍为匿名。`, `We will check ${count} earlier ${count === 1 ? 'review' : 'reviews'} from this browser. Eligible reviews move to this account and remain anonymous to other readers.`)}</p>
    <p class="muted">${t('同一开课记录已有账户点评时，会保留该点评并跳过旧点评。', 'If your account already has a review for that offering, it is kept and the earlier review is skipped.')}</p>
    <form id="account-bind-form" class="account-form">
      ${accountFormError()}
      <div class="form-actions">
        <button class="button secondary" type="button" data-action="account-profile">${t('取消', 'Cancel')}</button>
        <button class="button" type="submit">${t('确认绑定', 'Confirm linking')}</button>
      </div>
    </form>`);
}

async function showAccountEntry(flow) {
  if (isOffline) {
    accountDialog(t('账户', 'Account'),
      `<p class="muted">${t('邮箱登录用于在线版的共享点评。此离线版的点评继续保存在当前浏览器。', 'Email sign-in is for shared reviews on the online site. This offline edition saves reviews in this browser.')}</p>`);
    return;
  }
  if (state.auth.status === 'loading') {
    accountDialog(t('账户', 'Account'), `<p role="status" class="muted">${t('正在检查登录状态', 'Checking your sign-in status')}</p>`);
    await loadAccountSession();
    if (!currentAccountFlow(flow)) return;
    if (state.auth.account && flow.intent) {
      await refreshReviews({ renderPage: false });
      if (!currentAccountFlow(flow) || resumeReviewAction(flow.intent)) return;
    }
  }
  if (state.auth.account) return showAccountProfile(flow);
  if (state.auth.status === 'error') {
    accountDialog(t('暂时无法检查登录状态', 'Could not check sign-in'),
      `<div class="form-actions"><button class="button" type="button" data-action="account-retry-session">${t('重试', 'Try again')}</button></div>`);
    return;
  }
  if (!state.auth.enabled) {
    accountDialog(t('邮箱登录暂未开放', 'Email sign-in is unavailable'),
      `<div class="form-actions"><button class="button" type="button" data-action="account-retry-session">${t('重试', 'Try again')}</button></div>`);
    return;
  }
  showAuthEmail(flow);
}

function openAccount(intent = null) {
  accountFlow = newAccountFlow(intent);
  void showAccountEntry(accountFlow);
}

function accountFailure(error) {
  const messages = {
    invalid_email: ['请输入有效的港科大邮箱前缀。', 'Enter a valid HKUST email prefix.'],
    auth_unavailable: ['邮箱登录暂不可用，请稍后再试。', 'Email sign-in is unavailable. Try again later.'],
    code_rate_limited: ['请求过于频繁，请稍后再试。', 'Too many requests. Try again later.'],
    code_delivery_failed: ['验证码发送失败，请稍后再试。', 'The code could not be sent. Try again later.'],
    invalid_code: ['验证码无效或已过期，请核对或重发验证码。', 'The code is incorrect or expired. Check it or request a new one.'],
    invalid_registration: ['邮箱验证已过期，请重新验证邮箱。', 'Email verification has expired. Verify your email again.'],
    invalid_handle: ['请输入 1–40 个可见字符作为专属 ID。', 'Enter 1–40 visible characters for your unique ID.'],
    invalid_display_name: ['显示名称最多 40 个字符。', 'Display name can be up to 40 characters.'],
    handle_taken: ['这个专属 ID 已被使用，请换一个。', 'This unique ID is taken. Choose another.'],
    account_exists: ['此邮箱已有账户，请重新验证以登录。', 'This email already has an account. Verify it again to sign in.'],
    sign_in_required: ['登录已过期，请重新登录。', 'Your sign-in expired. Sign in again.'],
    legacy_already_bound: ['此浏览器的旧点评已有绑定记录。', 'This browser’s earlier reviews have already been linked.'],
  };
  if (Object.hasOwn(messages, error.code)) return t(...messages[error.code]);
  if (error.status === 429) return t('请求过于频繁，请稍后再试。', 'Too many requests. Try again later.');
  return t('暂时无法完成操作，请重试。', 'Could not complete the request. Try again.');
}

async function finishAccountLogin(account, flow, form) {
  const shouldResume = currentAccountFlow(flow, form);
  state.auth = { ...state.auth, account, status: 'ready' };
  flow.registrationToken = '';
  flow.code = '';
  try {
    await loadCoursebook();
  } catch {
    state.auth.status = 'content-error';
    if (!isPublicPage()) render();
    return;
  }
  if (!state.auth.account) return;
  await refreshReviews({ renderPage: false });
  if (isPublicPage()) {
    accountFlow = null;
    return;
  }
  render();
  if (!state.auth.account) return;
  notify(t('已登录', 'Signed in'));
  if (!shouldResume || accountFlow !== flow) return;
  if (flow.intent && resumeReviewAction(flow.intent)) return;
  const handleDraft = flow.handleDraft;
  flow.handleDraft = null;
  if (handleDraft?.email === account.email) return showAccountHandle(flow, handleDraft.handle);
  accountFlow = null;
  main.focus({ preventScroll: true });
}

async function saveAccountHandle(handle, flow, form) {
  if (accountHandlePending || !currentAccountFlow(flow, form)) return;
  const previousAccount = state.auth.account;
  if (!previousAccount) throw Object.assign(new Error('Missing account'), { code: 'sign_in_required' });
  accountHandlePending = true;
  let saved = false;
  try {
    const { account } = await api('/api/auth/handle', { method: 'POST', data: { handle } });
    if (!account || account.email !== previousAccount.email) throw new Error('Missing updated account');
    if (state.auth.account?.email !== account.email) return;
    state.auth.account = account;
    saved = true;
    notify(t('专属 ID 已更新', 'Unique ID updated'));
  } finally {
    accountHandlePending = false;
    if (saved && currentAccountFlow(flow, form)) showAccountProfile(flow, 'account-edit-handle');
    else if (modal.open && accountFlow && modal.querySelector('#account-logout-form')) showAccountProfile(accountFlow);
  }
}

async function handleAccountSubmit(event) {
  const form = event.target;
  if (!['account-email-form', 'account-code-form', 'account-register-form', 'account-handle-form', 'account-bind-form', 'account-logout-form'].includes(form.id)) return;
  event.preventDefault();
  const flow = accountFlow;
  if (isOffline || !flow) return;
  const controls = [...form.querySelectorAll('button[type="submit"], [data-action="account-cancel-handle"]')];
  if (controls.some(button => button.disabled)) return;
  const errorBox = form.querySelector('.form-error');
  const values = new FormData(form);
  const handleBeforeSubmit = form.id === 'account-handle-form' ? state.auth.account : null;
  controls.forEach(button => { button.disabled = true; });
  errorBox.hidden = true;
  try {
    if (form.id === 'account-email-form' || (form.id === 'account-code-form' && event.submitter?.value === 'resend')) {
      const resend = form.id === 'account-code-form';
      let email = flow.email;
      if (!resend) {
        const prefix = emailPrefix(values.get('email'));
        if (!emailPrefixPattern.test(prefix) || prefix.includes('..')) {
          throw Object.assign(new Error('Invalid email'), { code: 'invalid_email' });
        }
        flow.prefix = prefix;
        email = prefix + emailSuffix;
      }
      await api('/api/auth/code', { method: 'POST', data: { email } });
      flow.email = email;
      if (currentAccountFlow(flow, form)) showAuthCode(flow, resend);
    } else if (form.id === 'account-code-form') {
      const code = String(values.get('code') || '').trim();
      const result = await api('/api/auth/verify', { method: 'POST', data: { email: flow.email, code } });
      if (result.account) {
        await finishAccountLogin(result.account, flow, form);
      } else if (typeof result.registrationToken === 'string' && result.registrationToken) {
        if (currentAccountFlow(flow, form)) {
          flow.code = '';
          flow.registrationToken = result.registrationToken;
          showAuthRegistration(flow);
        }
      } else {
        throw new Error('Missing verification result');
      }
    } else if (form.id === 'account-register-form') {
      const handle = String(values.get('handle') || '').trim();
      const displayName = String(values.get('displayName') || '').trim();
      if (Array.from(displayName).length > 40) throw Object.assign(new Error('Invalid display name'), { code: 'invalid_display_name' });
      const { account } = await api('/api/auth/register', { method: 'POST', data: { registrationToken: flow.registrationToken, handle, displayName } });
      if (!account) throw new Error('Missing account');
      await finishAccountLogin(account, flow, form);
    } else if (form.id === 'account-handle-form') {
      await saveAccountHandle(String(values.get('handle') || '').trim(), flow, form);
    } else if (form.id === 'account-bind-form') {
      flow.bindResult = await api('/api/auth/bind-reviews', { method: 'POST', data: {} });
      await Promise.all([loadAccountSession(), refreshReviews({ renderPage: false })]);
      render();
      if (currentAccountFlow(flow, form)) showAccountProfile(flow);
      else notify(bindingSummary(flow.bindResult));
    } else {
      await api('/api/auth/logout', { method: 'POST', data: {} });
      resetSignIn();
      notify(t('已退出登录', 'Signed out'));
    }
  } catch (error) {
    if (currentAccountFlow(flow, form)) {
      if (form.id === 'account-handle-form' && (error.code === 'sign_in_required' || error.status === 401)) {
        if (state.auth.account !== handleBeforeSubmit) return;
        resetSignIn();
        accountFlow.email = handleBeforeSubmit?.email || '';
        accountFlow.handleDraft = { email: accountFlow.email, handle: String(values.get('handle') || '') };
        showAuthEmail(accountFlow);
        const signInError = main.querySelector('#account-email-form .form-error');
        signInError.textContent = accountFailure({ code: 'sign_in_required' });
        signInError.hidden = false;
        return;
      }
      errorBox.textContent = accountFailure(error);
      errorBox.hidden = false;
    }
  } finally {
    controls.forEach(button => { button.disabled = false; });
  }
}

function courseOptionGroups(selected) {
  return terms.map(term => `<optgroup label="${termName(term)} ${term === 'spring' ? '2027' : '2026'}">
    ${catalogData.courses.filter(course => course.term === term).map(course =>
      `<option value="${codeOf(course.key)}" ${selected === course.key ? 'selected' : ''}>${codeOf(course.code)} · ${esc(course.title)}</option>`
    ).join('')}</optgroup>`).join('');
}

function optionList(map, selected, none = t('不填', 'Optional')) {
  return `<option value="">${none}</option>` + Object.entries(map).map(([value, label]) =>
    `<option value="${esc(value)}" ${String(selected ?? '') === value ? 'selected' : ''}>${label}</option>`).join('');
}

let reviewDraft = null;
let reviewDraftRoute = '';
const isReviewEditor = page => page === 'write-review' || page === 'edit-review';

function instructorForReview(course, sectionId) {
  if (!course) return '';
  const section = course.sections.find(item => item.id === sectionId);
  const names = [...new Set((section ? [section] : course.sections).map(item => instructorName(item.teacher)).filter(Boolean))];
  return names.length ? names.join(' · ') : teacherPending();
}

function reviewEditorPage({ page, id, params }) {
  const editing = page === 'edit-review';
  const review = editing ? state.reviews.find(item => item.id.toUpperCase() === id && item.mine) : null;
  if (editing && !review) {
    if (state.reviewsStatus === 'error') return empty(t('点评暂时无法加载', 'Reviews could not load'), '', retryButton());
    return state.reviewsStatus === 'loading' ? empty(t('正在读取点评', 'Loading reviews'), '') :
      empty(t('无法编辑这条点评', 'This review cannot be edited'), '', `<a class="button" href="#/reviews">${t('返回点评', 'Back to reviews')}</a>`);
  }
  const draft = reviewDraftRoute === location.hash ? reviewDraft : null;
  const course = courseIndex.get(review?.code || draft?.code || id);
  const existingReview = !editing && course ? state.reviews.find(item => item.mine && item.code === course.key) : null;
  const fromCourse = params.get('from') === 'course' && course;
  const offeringTerm = course ? offeringTermName(course.term) : '';
  const courseOptions = catalogData.courses.map(item => ({ value: item.key, label: `${item.code} · ${item.title} · ${offeringTermName(item.term)}` }));
  return reviewEditorViews.renderReviewEditor({
    t, esc, course, courses: courseOptions, review, draft,
    editHref: existingReview ? `#/edit-review/${existingReview.id}${fromCourse ? '?from=course' : ''}` : '',
    allowCourseChange: !editing && !id,
    terms: course ? [{ value: course.term, label: offeringTerm }] : [],
    courseTerm: course?.term, termLabel: offeringTerm,
    instructorName: instructorForReview(course, (draft ?? review)?.section), weekday, assessments, isOffline,
    backHref: fromCourse ? `#/course/${course.key}` : '#/reviews',
    backLabel: fromCourse ? t('返回课程', 'Back to course') : t('返回点评', 'Back to reviews'),
  });
}

function reviewFormValues(form) {
  const data = new FormData(form);
  const workload = data.get('workload');
  return {
    code: data.get('code') ?? form.dataset.code ?? '',
    section: data.get('section') || null,
    rating: Number(data.get('rating')),
    grade: String(data.get('grade') || '').trim() || null,
    workload: workload == null || workload === '' ? null : Number(workload),
    difficulty: data.get('difficulty') ? Number(data.get('difficulty')) : null,
    assessment: data.get('assessment') || null,
    body: String(data.get('body') || ''),
  };
}

function openReview(code = '', review = null, draft = null) {
  review ??= state.reviews.find(item => item.code === code && item.mine);
  const current = targetRoute();
  const fromCourse = current.page === 'course' || current.params.get('from') === 'course';
  const route = review ? `#/edit-review/${review.id}` : code ? `#/write-review/${code}` : '#/write-review';
  const href = route + (fromCourse ? '?from=course' : '');
  reviewDraft = draft;
  reviewDraftRoute = href;
  if (location.hash === href) render();
  else location.hash = href;
}

function updateReviewPreview(value) {
  const preview = document.getElementById('review-preview');
  const count = document.getElementById('review-character-count');
  if (!preview || !count) return;
  const length = Array.from(value.trim()).length;
  const limit = Number(count.dataset.limit);
  count.textContent = `${length} / ${limit}`;
  count.classList.toggle('invalid', length > limit);
  preview.innerHTML = reviewEditorViews.renderReviewMarkdown(value, esc) || `<p class="muted">${esc(preview.dataset.empty)}</p>`;
}

function reviewHasContent(body) {
  const templateHeadings = new Set(reviewEditorViews.reviewEditorTopics.flatMap(({ zh, en }) =>
    [zh, translate('zh-Hant', zh, ''), en].map(label => `## ${label}`)));
  const content = body.split('\n').filter(line => !templateHeadings.has(line.trim())).join('\n').trim();
  return Array.from(content).length >= 10;
}

function insertReviewTemplate(heading) {
  const body = document.getElementById('review-body');
  if (!body || !heading) return;
  const lines = body.value.split('\n');
  const existing = lines.findIndex(line => line.trim() === heading);
  if (existing >= 0) {
    const position = lines.slice(0, existing + 1).join('\n').length;
    body.focus();
    body.setSelectionRange(position, position);
    return;
  }
  const end = body.selectionEnd;
  const before = body.value.slice(0, end);
  const after = body.value.slice(end);
  const prefix = before && !before.endsWith('\n\n') ? before.endsWith('\n') ? '\n' : '\n\n' : '';
  const suffix = after ? '\n\n' : '\n';
  body.setRangeText(`${prefix}${heading}${suffix}`, end, end, 'end');
  body.focus();
  updateReviewPreview(body.value);
}

function openGlobalSearch() {
  if (signInRequired() || !globalSearchViews || modal.open) return;
  const { page, id, params } = targetRoute();
  const category = id.toLowerCase();
  modal.innerHTML = globalSearchViews.renderGlobalSearchDialog({
    t, esc, query: page === 'search' ? params.get('q') || '' : '',
    type: page === 'search' && globalSearchViews.globalSearchTypes.includes(category) ? category : 'courses',
  });
  modal.showModal();
  const input = document.getElementById('global-search-input');
  input.focus();
  input.select();
}

function openDelete(id) {
  dialogFrame(t('删除这条点评？', 'Delete this review?'),
    `<p class="muted small">${t('删除后，这条点评会从课程页和点评列表移除。', 'The review will be removed from the course and community pages.')}</p>
    <form id="delete-form" data-id="${esc(id)}"><p class="form-error" role="alert" hidden></p>
    <div class="form-actions"><button type="button" class="button secondary" data-action="close-modal">${t('取消', 'Cancel')}</button>
    <button type="submit" class="button danger">${t('删除点评', 'Delete review')}</button></div></form>`);
}

function openReport(id, draft = '') {
  const reasons = {
    'off-topic': t('与课程无关', 'Off topic'), harassment: t('人身攻击', 'Harassment'),
    privacy: t('包含个人隐私', 'Personal information'), other: t('其他', 'Other'),
  };
  dialogFrame(t('举报点评', 'Report review'),
    `<form id="report-form" data-id="${esc(id)}"><label class="field">${t('举报原因', 'Reason')}
    <select name="reason" required>${optionList(reasons, draft, t('请选择', 'Choose one'))}</select></label>
    <p class="form-error" role="alert" hidden></p><div class="form-actions">
    <button type="button" class="button secondary" data-action="close-modal">${t('取消', 'Cancel')}</button>
    <button type="submit" class="button">${t('提交举报', 'Submit report')}</button></div></form>`);
}

function resumeReviewAction({ action, code, id, draft }) {
  if (action === 'write-review') {
    openReview(code, null, draft);
    return true;
  }
  const review = state.reviews.find(item => item.id === id);
  if (action === 'report-review' && review && !review.mine) {
    openReport(id, draft);
    return true;
  }
  if (review?.mine && action === 'edit-review') {
    openReview(review.code, review, draft);
    return true;
  }
  if (review?.mine && action === 'delete-review') {
    openDelete(id);
    return true;
  }
  notify(t('这项点评操作当前不可用。', 'This review action is unavailable.'));
  return false;
}

function actionError(error) {
  if (error.code === 'invalid_grade') return t('成绩最多可填写 32 个可见字符。', 'Enter up to 32 visible characters for the grade.');
  if (error.code === 'review_text_required') return t('请在模板标题之外写至少 10 个字的点评。', 'Write at least 10 characters in addition to any template headings.');
  if (error.status === 409) return t('这项操作已经提交过。已有点评可以在课程页编辑。', 'This action was already submitted. You can edit an existing review on its course page.');
  if (error.status === 400 || error.status === 422) return t('请核对表单。正文需为 10–1600 字。', 'Check the form. Reviews must contain 10–1,600 characters.');
  if (error.status === 403 || error.status === 404) return t('当前浏览器无法执行这项操作。', 'This action is unavailable in the current browser.');
  if (error.status === 429) return t('操作太频繁，请稍后再试。', 'Too many requests. Try again later.');
  return t('暂时无法保存，请稍后再试。', 'Could not save. Please try again.');
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (['global-search-form', 'global-search-page-form'].includes(form.id)) {
    event.preventDefault();
    const data = new FormData(form);
    const query = String(data.get('query') || '').trim();
    if (!query) return form.elements.query.focus();
    if (modal.open) modal.close();
    const href = globalSearchViews.globalSearchHref(query, data.get('type'));
    if (location.hash === href) render({ navigate: true });
    else location.hash = href;
    return;
  }
  if (!['review-form', 'delete-form', 'report-form'].includes(form.id)) return;
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  const errorBox = form.querySelector('.form-error');
  const formData = new FormData(form);
  const id = form.dataset.id;
  const submittedAt = location.hash;
  let reviewData;
  button.disabled = true;
  errorBox.hidden = true;
  try {
    if (form.id === 'review-form') {
      reviewData = reviewFormValues(form);
      reviewData.body = reviewData.body.trim();
      if (!reviewHasContent(reviewData.body)) throw Object.assign(new Error('Missing review text'), { code: 'review_text_required' });
      if (reviewData.grade && Array.from(reviewData.grade.normalize('NFC')).length > 32) {
        throw Object.assign(new Error('Invalid grade'), { code: 'invalid_grade' });
      }
      const { review } = await api(id ? `/api/reviews/${id}` : '/api/reviews', { method: id ? 'PATCH' : 'POST', data: reviewData });
      if (signInRequired()) return;
      state.reviews = [review, ...state.reviews.filter(item => item.id !== review.id)];
      notify(id ? t('点评已更新', 'Review updated') : (isOffline ? t('点评已保存', 'Review saved') : t('点评已发布', 'Review posted')));
      if (location.hash === submittedAt) location.hash = `#/reviews/${review.id}`;
      else if (!document.getElementById('review-form')) render();
      void refreshReviews();
      return;
    } else if (form.id === 'delete-form') {
      await api(`/api/reviews/${id}`, { method: 'DELETE' });
      notify(t('点评已删除', 'Review deleted'));
    } else {
      await api(`/api/reviews/${id}/report`, { method: 'POST', data: { reason: formData.get('reason') } });
      notify(t('已收到举报', 'Report received'));
    }
    if (modal.open) modal.close();
    await refreshReviews();
  } catch (error) {
    if (!isOffline && (error.status === 401 || error.code === 'sign_in_required')) {
      resetSignIn(form.id === 'review-form' ? { action: id ? 'edit-review' : 'write-review', id, code: reviewData?.code, draft: reviewData } :
        { action: form.id === 'delete-form' ? 'delete-review' : 'report-review', id, draft: formData.get('reason') });
      return;
    }
    errorBox.textContent = actionError(error);
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.addEventListener('submit', handleAccountSubmit);
modal.addEventListener('close', () => {
  if (!modal.open && !signInRequired()) accountFlow = null;
});

function emailPrefix(value) {
  const address = String(value || '').trim().toLowerCase();
  return address.endsWith(emailSuffix) ? address.slice(0, -emailSuffix.length) : address;
}

document.addEventListener('input', event => {
  const { id, value } = event.target;
  if (id === 'course-search') {
    state.filter.q = value;
    updateCourseResults();
  } else if (id === 'review-body') {
    updateReviewPreview(value);
  } else if (accountFlow && id === 'account-email') {
    accountFlow.prefix = value;
    if (value.trim().toLowerCase().endsWith(emailSuffix)) {
      accountFlow.prefix = emailPrefix(value);
      event.target.value = accountFlow.prefix;
    }
  } else if (accountFlow && id === 'account-code') {
    accountFlow.code = value;
  } else if (accountFlow && id === 'account-handle') {
    accountFlow.handle = value;
  } else if (accountFlow && id === 'account-display-name') {
    accountFlow.displayName = value;
  }
});

document.addEventListener('change', event => {
  const control = event.target;
  if (control.id === 'locale-filter' && Object.hasOwn(locales, control.value)) {
    const reviewForm = document.getElementById('review-form');
    if (reviewForm) {
      reviewDraft = reviewFormValues(reviewForm);
      reviewDraftRoute = location.hash;
    }
    state.lang = control.value;
    persist();
    render();
    document.getElementById(control.id)?.focus({ preventScroll: true });
  } else if (control.id === 'review-course' || control.id === 'review-sort') {
    state.reviewFilter[control.id === 'review-course' ? 'code' : 'sort'] = control.value;
    render();
    document.getElementById(control.id)?.focus({ preventScroll: true });
  } else if (Object.hasOwn(detailReviewFields, control.id)) {
    const { page, id } = targetRoute();
    const course = page === 'course' && courseIndex.get(id);
    if (!course) return;
    state.detailReviewFilters.set(id, { ...state.detailReviewFilters.get(id), [detailReviewFields[control.id]]: control.value });
    updateCourseReviewBody(course, control.id);
  } else if (control.id === 'form-course') {
    reviewDraft = { ...reviewFormValues(control.form), section: null };
    reviewDraftRoute = location.hash;
    render();
    document.getElementById(control.id)?.focus({ preventScroll: true });
  } else if (control.id === 'form-section') {
    const course = courseIndex.get(reviewFormValues(control.form).code);
    const instructor = document.getElementById('review-editor-instructor');
    if (instructor) instructor.textContent = instructorForReview(course, control.value);
  }
});

function preserveActionFocus(element) {
  if (!element.id && !element.dataset.action) return;
  const target = [...document.querySelectorAll('[data-action]')].find(button =>
    (button.dataset.action === element.dataset.action ||
      (element.dataset.action === 'plan-add' && button.dataset.action === 'plan-remove')) &&
    button.dataset.code === element.dataset.code && button.dataset.value === element.dataset.value &&
    button.dataset.section === element.dataset.section);
  target?.focus({ preventScroll: true });
}

function setCatalogTerm(term) {
  if (term === state.filter.term) return;
  state.filter.term = term;
  state.filter.half = 'all';
}

document.addEventListener('click', async event => {
  if (event.target.closest('.skip-link')) {
    event.preventDefault();
    main.focus();
    return;
  }
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, code, section, value, id } = control.dataset;
  const course = courseIndex.get(code);
  if (action === 'archive-open-course') {
    const details = document.getElementById(control.dataset.courseId);
    if (details instanceof HTMLDetailsElement) {
      details.open = true;
      details.querySelector('summary')?.focus({ preventScroll: true });
      details.scrollIntoView({ block: 'start' });
    }
    return;
  } else if (action === 'global-search-open') {
    openGlobalSearch();
    return;
  } else if (action === 'review-insert-template') {
    insertReviewTemplate(control.dataset.template);
    return;
  } else if (action === 'account-open') {
    openAccount();
    return;
  } else if (action === 'account-retry-session') {
    void initializeSession();
    return;
  } else if (action === 'account-change-email' && accountFlow) {
    accountFlow.registrationToken = '';
    accountFlow.code = '';
    showAuthEmail(accountFlow);
    return;
  } else if (action === 'account-prepare-bind' && accountFlow) {
    showAccountBinding(accountFlow);
    return;
  } else if (action === 'account-profile' && accountFlow) {
    showAccountProfile(accountFlow);
    return;
  } else if (action === 'account-edit-handle' && accountFlow && !accountHandlePending) {
    accountFlow.intent = null;
    showAccountHandle(accountFlow);
    return;
  } else if (action === 'account-cancel-handle' && accountFlow) {
    showAccountProfile(accountFlow, 'account-edit-handle');
    return;
  } else if (action === 'jump-to-course-panel' && value === 'course-sections') {
    const panel = document.getElementById(value);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'start' });
    return;
  } else if (action === 'clear-detail-review-filters' && course) {
    state.detailReviewFilters.set(code, { sort: state.detailReviewFilters.get(code)?.sort });
    updateCourseReviewBody(course, 'detail-review-rating');
    return;
  } else if (action === 'term-filter') {
    setCatalogTerm(value);
    if (targetRoute().page === 'courses') history.replaceState(null, '', `#/courses/${value}`);
  } else if (action === 'kind-filter' || (action === 'half-filter' && terms.includes(state.filter.term))) {
    state.filter[action === 'kind-filter' ? 'kind' : 'half'] = value;
    for (const button of control.parentElement.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.value === value));
    }
    return updateCourseResults();
  } else if (action === 'reset-filter') {
    state.filter = { ...state.filter, q: '', kind: 'all', half: 'all' };
  } else if (action === 'compare-toggle' && course) {
    if (state.compare.includes(code)) state.compare = state.compare.filter(item => item !== code);
    else {
      if (state.compare.length >= 3) return notify(t('最多同时比较 3 门课', 'Compare up to 3 courses at a time'));
      state.compare.push(code);
      notify(t(`${course.code} 已加入对比`, `${course.code} added to comparison`));
    }
  } else if (action === 'compare-clear') {
    state.compare = [];
  } else if (action === 'plan-add' && course?.sections.some(item => item.id === section)) {
    state.plan[code] = section;
    state.planTerm = course.term;
    notify(t(`${course.code} ${section} 已加入课表`, `${course.code} ${section} added to your plan`));
  } else if (action === 'plan-remove' && course) {
    delete state.plan[code];
    notify(t(`${course.code} 已移出课表`, `${course.code} removed from your plan`));
  } else if (action === 'plan-term' && terms.includes(value)) {
    state.planTerm = value;
    history.replaceState(null, '', `#/plan/${value}`);
  } else if (action === 'plan-clear') {
    const term = terms.includes(value) ? value : state.planTerm;
    dialogFrame(t(`清空${termName(term)}课表？`, `Clear your ${termName(term)} plan?`),
      `<p class="muted small">${t('本学期已加入的班次都会移除。', 'This removes all sections for this term.')}</p>
       <div class="form-actions"><button class="button secondary" data-action="close-modal">${t('取消', 'Cancel')}</button>
       <button class="button danger" data-action="plan-clear-confirm" data-value="${term}">${t('清空课表', 'Clear plan')}</button></div>`);
    return;
  } else if (action === 'plan-clear-confirm' && terms.includes(value)) {
    state.plan = Object.fromEntries(Object.entries(state.plan).filter(([key]) => courseIndex.get(key)?.term !== value));
    modal.close();
    notify(t('课表已清空', 'Plan cleared'));
  } else if (action === 'copy-course') {
    const url = new URL(`#/course/${code}`, location.href).href;
    try { await navigator.clipboard.writeText(url); notify(t('课程链接已复制', 'Course link copied')); }
    catch { dialogFrame(t('课程链接', 'Course link'), `<label class="field">${t('请手动复制', 'Copy manually')}<input readonly value="${esc(url)}"></label>`); }
    return;
  } else if (['write-review', 'edit-review', 'delete-review', 'report-review'].includes(action)) {
    const intent = { action, code, id };
    if (!isOffline && !state.auth.account) openAccount(intent);
    else resumeReviewAction(intent);
    return;
  } else if (action === 'close-modal') {
    modal.close();
    return;
  } else if (action === 'retry-reviews') {
    state.reviewsStatus = 'loading';
    render();
    await refreshReviews();
    return;
  } else {
    return;
  }
  persist();
  render();
  preserveActionFocus(control);
});

function applyRouteTerm() {
  const { page, id } = targetRoute();
  const term = id.toLowerCase();
  if (page === 'courses') {
    setCatalogTerm(terms.includes(term) ? term : 'all');
  } else if (page === 'plan' && terms.includes(term)) {
    state.planTerm = term;
  }
}

let lastRouteWasPublic = false;
function renderRoute({ navigate = false } = {}) {
  const publicPage = isPublicPage();
  const checkSession = !isOffline && !publicPage && (state.auth.status === 'idle' ||
    (lastRouteWasPublic && (state.auth.account || state.auth.status === 'error')));
  lastRouteWasPublic = publicPage;
  if (checkSession && state.auth.status !== 'loading') {
    void initializeSession({ navigate });
  } else {
    render({ navigate });
  }
}

window.addEventListener('hashchange', () => {
  if (modal.open) modal.close();
  if (reviewDraftRoute !== location.hash) reviewDraft = null;
  applyRouteTerm();
  renderRoute({ navigate: true });
});

applyRouteTerm();
if (isOffline) {
  indexCoursebook();
  render();
  void refreshReviews();
} else {
  renderRoute();
}
