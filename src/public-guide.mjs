const guideLinks = [
  { page: 'home', href: '#/', label: ['入学导览', 'Getting started'] },
  { page: 'archive', href: '#/archive', label: ['往届课表', 'Past timetables'] },
  { page: 'community', href: '#/community', label: ['选课社区', 'Course community'] },
];

export function renderPublicHeader({ t, mark, languageSelect, page }) {
  const active = page === 'archive' || page === 'community' ? page : 'home';
  return `<div class="shell header-row public-guide-header">
    <a class="brand" href="#/" aria-label="MSBA Coursebook · ${t('入学导览', 'Getting started')}">${mark}MSBA Coursebook</a>
    <nav class="main-nav" aria-label="${t('主导航', 'Main navigation')}">
      ${guideLinks.map(({ page, href, label }) =>
        `<a href="${href}"${page === active ? ' aria-current="page"' : ''}>${t(...label)}</a>`).join('')}
    </nav>
    <div class="header-tools">${languageSelect}</div>
  </div>`;
}

export function renderPublicGuide({ t, isOffline = false }) {
  const communityAccess = isOffline
    ? t('在此浏览器使用', 'Use in this browser')
    : t('需港科大邮箱验证', 'HKUST email verification required');
  return `<section class="hero public-guide-hero" aria-labelledby="public-guide-title">
    <div class="hero-content">
      <h1 id="public-guide-title">${t('港科大 MSBA 入学导览', 'Your HKUST MSBA course guide')}</h1>
      <p>${t('拿到录取后，可以先了解课程安排、上课地点和一周的上课节奏。', 'After receiving your offer, explore course options, teaching locations and what a typical week can look like.')}</p>
    </div>
    <div class="hero-photo"><span class="hero-loc">${t('李兆基商学大楼', 'Lee Shau Kee Business Building')}</span></div>
  </section>
  <div class="public-guide-entries">
    <a class="public-guide-entry public-guide-entry-primary" href="#/archive" aria-labelledby="public-guide-archive-title" aria-describedby="public-guide-archive-access public-guide-archive-description">
      <span class="public-guide-entry-access" id="public-guide-archive-access">${t('无需登录', 'Open to visitors')}</span>
      <h2 id="public-guide-archive-title">${t('查看往届课表', 'Browse past timetables')}</h2>
      <p id="public-guide-archive-description">${t('按学年和学期查看参考周课表，点开课程查看班次、时间和地点。', 'Browse weekly timetables by academic year and term. Open a course to see its sections, times and locations.')}</p>
      <span class="public-guide-entry-arrow" aria-hidden="true">→</span>
    </a>
    <a class="public-guide-entry" href="#/community" aria-labelledby="public-guide-community-title" aria-describedby="public-guide-community-access public-guide-community-description">
      <span class="public-guide-entry-access" id="public-guide-community-access">${communityAccess}</span>
      <h2 id="public-guide-community-title">${t('进入选课社区', 'Enter the course community')}</h2>
      <p id="public-guide-community-description">${t('规划个人课表、比较课程，并阅读或发布同学点评。', 'Plan your timetable, compare courses, and read or write student reviews.')}</p>
      <span class="public-guide-entry-arrow" aria-hidden="true">→</span>
    </a>
  </div>`;
}
