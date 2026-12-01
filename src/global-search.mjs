export const globalSearchTypes = ['courses', 'teachers', 'reviews'];

const categoryLabels = {
  courses: ['课程', 'Courses'],
  teachers: ['教师', 'Instructors'],
  reviews: ['点评', 'Reviews'],
};
const searchQueryLimit = 100;

export function globalSearchHref(query, type) {
  const category = globalSearchTypes.includes(type) ? type : 'courses';
  return `#/search/${category}?${new URLSearchParams({ q: cleanSearchQuery(query) })}`;
}

export function renderGlobalSearchTrigger(t) {
  return `<button class="button secondary global-search-trigger" data-action="global-search-open" type="button"
    aria-label="${t('站内搜索', 'Site search')}" aria-haspopup="dialog" title="${t('站内搜索', 'Site search')}">
    <span class="global-search-icon" aria-hidden="true"></span>
  </button>`;
}

function normalizedQuery(value, normalize) {
  return normalize(String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, ''))
    .toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function cleanSearchQuery(query) {
  return String(query ?? '').trim().slice(0, searchQueryLimit).trimEnd();
}

function matchRank(fields, exact, terms, normalize) {
  const values = fields.map(field => normalizedQuery(field, normalize)).filter(Boolean);
  if (values.some(value => value === exact)) return 3;
  if (values.some(value => value.startsWith(exact))) return 2;
  if (values.some(value => value.includes(exact))) return 1;
  return terms.every(term => values.some(value => value.includes(term))) ? 0 : -1;
}

function searchInstructors(courses, facultyProfiles) {
  const records = new Map();
  for (const course of courses) {
    for (const { teacher } of course.sections) {
      if (!teacher) continue;
      const profile = facultyProfiles[teacher];
      const name = profile?.name || teacher;
      if (!records.has(name)) records.set(name, { name, aliases: new Set(), courses: new Set(), profile });
      const record = records.get(name);
      record.aliases.add(teacher);
      for (const alias of profile?.aliases || []) record.aliases.add(alias);
      record.courses.add(course);
    }
  }
  return [...records.values()];
}

function searchCourseFields(course) {
  return course ? [course.code, course.title, course.titleZh] : [];
}

export function searchCoursebook({ query, type, courses = [], facultyProfiles = {}, reviews = [], normalize = String }) {
  query = cleanSearchQuery(query);
  const exact = normalizedQuery(query, normalize);
  if (!exact) return [];
  const terms = query.normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u)
    .map(term => normalizedQuery(term, normalize)).filter(Boolean);
  let records;
  let fields;

  if (type === 'teachers') {
    records = searchInstructors(courses, facultyProfiles);
    fields = teacher => [teacher.name, ...teacher.aliases];
  } else if (type === 'reviews') {
    const courseIndex = new Map(courses.map(course => [course.key, course]));
    records = reviews.map(review => {
      const course = courseIndex.get(review.code);
      const sections = course?.sections.filter(section => !review.section || section.id === review.section) || [];
      const instructors = [...new Set(sections.map(section => section.teacher).filter(Boolean))];
      return { review, course, instructors };
    });
    fields = ({ review, course, instructors }) => [review.body, review.code, ...searchCourseFields(course),
      ...instructors.flatMap(name => [name, facultyProfiles[name]?.name, ...(facultyProfiles[name]?.aliases || [])])];
  } else {
    records = courses;
    fields = course => searchCourseFields(course);
  }

  return records.map(record => ({ record, rank: matchRank(fields(record), exact, terms, normalize) }))
    .filter(result => result.rank >= 0)
    .sort((a, b) => b.rank - a.rank)
    .map(result => result.record);
}

function searchForm({ t, esc, query, type, id }) {
  const queryLabel = t('搜索关键词', 'Search keywords');
  return `<form class="global-search-form" id="${id}-form" role="search" aria-label="${esc(t('站内搜索', 'Site search'))}">
    <div class="global-search-field">
      <span class="global-search-icon" aria-hidden="true"></span>
      <input id="${id}-input" name="query" type="search" value="${esc(query)}" maxlength="${searchQueryLimit}"
        aria-label="${esc(queryLabel)}" placeholder="${esc(t('输入课名、课号、教师姓名或点评关键词', 'Enter a course, instructor, or review keyword'))}"
        autocomplete="off" required>
      <button class="button" type="submit">${t('搜索', 'Search')}</button>
    </div>
    <fieldset class="global-search-categories">
      <legend class="global-search-sr-only">${t('搜索类别', 'Search category')}</legend>
      ${globalSearchTypes.map(category => `<label class="global-search-category">
        <input type="radio" name="type" value="${category}"${type === category ? ' checked' : ''}>
        <span>${t(...categoryLabels[category])}</span>
      </label>`).join('')}
    </fieldset>
  </form>`;
}

export function renderGlobalSearchDialog({ t, esc, query = '', type = 'courses' }) {
  return `<div class="dialog-box global-search-dialog">
    <div class="dialog-head">
      <h2 id="modal-title">${t('站内搜索', 'Site search')}</h2>
      <button class="button ghost tiny global-search-dismiss" data-action="close-modal" type="button" aria-label="${esc(t('关闭', 'Close'))}">×</button>
    </div>
    ${searchForm({ t, esc, query, type, id: 'global-search' })}
  </div>`;
}

function searchTerm(course, t) {
  return course.term === 'spring' ? t('春季 2027', 'Spring 2027') : t('秋季 2026', 'Fall 2026');
}

function searchCourseLink(course, { t, esc, courseHref }) {
  return `<a href="${esc(courseHref(course))}">${esc(course.code)} · ${esc(course.title)}
    <span class="global-search-course-term">${esc(searchTerm(course, t))}</span></a>`;
}

function searchCourseItem(course, options) {
  const { t, esc, facultyProfiles, courseHref } = options;
  const teachers = [...new Set(course.sections.map(({ teacher }) => facultyProfiles[teacher]?.name || teacher).filter(Boolean))];
  const translatedTitle = t(course.titleZh, '');
  return `<li class="global-search-result panel">
    <p class="global-search-meta"><span class="code">${esc(course.code)}</span><span>${esc(searchTerm(course, t))}</span></p>
    <h2><a href="${esc(courseHref(course))}">${esc(course.title)}</a></h2>
    ${translatedTitle ? `<p class="global-search-description">${esc(translatedTitle)}</p>` : ''}
    ${teachers.length ? `<p class="global-search-description">${teachers.map(esc).join(' · ')}</p>` : ''}
  </li>`;
}

function searchInstructorItem(teacher, options) {
  const { t, esc } = options;
  const { bio, departmentBio, linkedin } = teacher.profile || {};
  const profiles = [[bio, t('MSBA 官方简介', 'MSBA profile')], [departmentBio, t('港科大官方简介', 'HKUST profile')], [linkedin, 'LinkedIn']];
  const links = profiles.filter(([href]) => href).map(([href, label]) =>
    `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`);
  return `<li class="global-search-result panel">
    <h2>${esc(teacher.name)}</h2>
    ${links.length ? `<div class="global-search-links">${links.join('')}</div>` : ''}
    <ul class="global-search-teaching" aria-label="${esc(t('授课记录', 'Course offerings'))}">
      ${[...teacher.courses].map(course => `<li>${searchCourseLink(course, options)}</li>`).join('')}
    </ul>
  </li>`;
}

function searchReviewExcerpt(body, query) {
  const text = body.replace(/\s+/gu, ' ').trim();
  const hitsAt = text.toLowerCase().indexOf(query.toLowerCase().trim());
  const offset = Math.max(0, hitsAt - 55);
  const start = Array.from(text.slice(0, offset)).length;
  const characters = Array.from(text);
  const end = start + 230;
  return `${start ? '…' : ''}${characters.slice(start, end).join('').trim()}${end < characters.length ? '…' : ''}`;
}

function searchReviewItem({ review, course, instructors }, { t, esc, query, facultyProfiles, reviewHref }) {
  const rating = Number(review.rating);
  const teachers = [...new Set(instructors.map(name => facultyProfiles[name]?.name || name))];
  const href = esc(reviewHref(review, course));
  return `<li class="global-search-result panel">
    <p class="global-search-meta"><span class="code">${esc(course?.code || review.code)}</span>
      ${course ? `<span>${esc(searchTerm(course, t))}</span>` : ''}
      ${review.section ? `<span>${esc(review.section)}</span>` : ''}
      ${Number.isInteger(rating) && rating >= 1 && rating <= 5 ? `<span>${esc(t(`${rating} 星`, `${rating}/5 stars`))}</span>` : ''}</p>
    <h2><a href="${href}">${esc(course?.title || review.code)}</a></h2>
    ${teachers.length ? `<p class="global-search-description">${teachers.map(esc).join(' · ')}</p>` : ''}
    <p class="global-search-excerpt">${esc(searchReviewExcerpt(review.body || '', query))}</p>
    <a class="global-search-read-review" href="${href}">${t('查看点评', 'Read review')}</a>
  </li>`;
}

export function renderGlobalSearchPage({
  t, esc, query = '', type = 'courses', courses, facultyProfiles = {}, reviews, reviewsStatus,
  normalize, courseHref = course => `#/course/${encodeURIComponent(course.key)}`,
  reviewHref = review => `#/reviews/${encodeURIComponent(review.id)}`,
}) {
  query = cleanSearchQuery(query);
  const category = globalSearchTypes.includes(type) ? type : 'courses';
  const records = searchCoursebook({ query, type: category, courses, facultyProfiles, reviews, normalize });
  const options = { t, esc, query, courseHref, reviewHref, facultyProfiles };
  const renderItem = { courses: searchCourseItem, teachers: searchInstructorItem, reviews: searchReviewItem }[category];
  const count = records.length;
  let results;

  if (!normalizedQuery(query, normalize || String)) {
    results = `<p class="empty">${t('输入关键词开始搜索。', 'Enter a keyword to start searching.')}</p>`;
  } else if (category === 'reviews' && reviewsStatus === 'loading') {
    results = `<p class="empty" role="status">${t('正在读取点评', 'Loading reviews')}</p>`;
  } else if (category === 'reviews' && reviewsStatus === 'error') {
    results = `<div class="empty"><p role="status">${t('点评暂时无法加载', 'Reviews could not load')}</p>
      <button class="button secondary tiny" type="button" data-action="retry-reviews">${t('重试', 'Retry')}</button></div>`;
  } else {
    results = `<p class="result-head" role="status">${esc(t(`${count} 条结果`, `${count} result${count === 1 ? '' : 's'}`))}</p>
      ${count ? `<ul class="global-search-results">${records.map(record => renderItem(record, options)).join('')}</ul>` :
        `<p class="empty">${t('没有匹配的结果。可以换个关键词，或试试其他类别。', 'No matches. Try a different keyword or search category.')}</p>`}`;
  }

  return `<section class="global-search-page" aria-labelledby="global-search-page-title">
    <h1 id="global-search-page-title">${t('搜索结果', 'Search results')}</h1>
    <div class="panel global-search-page-controls">${searchForm({ t, esc, query, type: category, id: 'global-search-page' })}</div>
    <div id="global-search-results">${results}</div>
  </section>`;
}
