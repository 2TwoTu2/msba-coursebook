const weekdays = [1, 2, 3, 4, 5, 6, 7];
const termNames = { fall: ['秋季', 'Fall'], spring: ['春季', 'Spring'] };
const halfNames = { 1: ['上半学期', 'First half'], 2: ['下半学期', 'Second half'] };
const eventNames = {
  class: ['集中授课', 'Intensive class'],
  exam: ['考试', 'Exam'],
  lab: ['实验', 'Lab'],
  presentation: ['展示', 'Presentation'],
};

function archiveLink(year, term, half) {
  return '#/archive?' + new URLSearchParams({ year, term, half });
}

function archiveControls(context) {
  const { t, esc, years, year, term, half, availableTerms } = context;
  const choice = (href, text, active) => `<a href="${esc(href)}"${active ? ' aria-current="true"' : ''}>${esc(text)}</a>`;
  return `<section class="archive-filters panel" aria-label="${t('课表筛选', 'Timetable filters')}">
    <div class="archive-filter">
      <span id="archive-year-label">${t('学年', 'Academic year')}</span>
      <nav aria-labelledby="archive-year-label">${years.map(item =>
        choice(archiveLink(item.key, 'fall', '1'), item.label, item.key === year.key)).join('')}</nav>
    </div>
    <div class="archive-filter">
      <span id="archive-term-label">${t('学期', 'Term')}</span>
      <nav aria-labelledby="archive-term-label">${availableTerms.map(item =>
        choice(archiveLink(year.key, item, '1'), t(...termNames[item]), item === term)).join('')}</nav>
    </div>
    <div class="archive-filter">
      <span id="archive-half-label">${t('阶段', 'Period')}</span>
      <nav aria-labelledby="archive-half-label">${Object.entries(halfNames).map(([item, names]) =>
        choice(archiveLink(year.key, term, item), t(...names), item === half)).join('')}</nav>
    </div>
  </section>`;
}

function timeRange({ start, end }, esc) {
  return `<span class="archive-time">${esc(start)}–${esc(end)}</span>`;
}

const titleOf = (course, t) => t(course.titleZh || course.title, course.title);
const detailId = course => `archive-course-${course.key || course.code}`;

function placeOf(item, t, venue) {
  return [item.campus ? venue(item.campus) : '', item.room ? t(item.room, item.roomEn || item.room) : ''].filter(Boolean).join(' · ');
}

function dayCard({ course, section, meeting }, { t, esc, venue }) {
  const place = placeOf(meeting, t, venue) || placeOf(section, t, venue);
  return `<li>
    <button class="archive-slot ${course.kind === 'required' ? 'archive-slot-required' : ''}" type="button"
      data-action="archive-open-course" data-course-id="${esc(detailId(course))}" aria-controls="${esc(detailId(course))}">
      ${timeRange(meeting, esc)}
      <span class="archive-slot-title">${esc(titleOf(course, t))}</span>
      <span class="archive-slot-code">${esc(course.code)} · ${esc(section.id)}</span>
      ${place ? `<span class="archive-slot-place">${esc(place)}</span>` : ''}
    </button>
  </li>`;
}

function weekGrid(records, context) {
  const { t, weekday } = context;
  const byDay = new Map(weekdays.map(day => [day, []]));
  for (const record of records) byDay.get(record.meeting.day)?.push(record);
  return `<section class="archive-week" aria-labelledby="archive-week-title">
    <div class="archive-section-heading">
      <div><h2 id="archive-week-title">${t('每周班次', 'Weekly class sections')}</h2>
        <p class="muted">${t('每门课通常只选一个班次。点开任一时段可查看该课程的完整安排。', 'Students usually choose one section per course. Open any slot to see the full course schedule.')}</p>
      </div>
      <div class="archive-week-legend">
        <span class="tag required">${t('必修', 'Required')}</span><span class="tag elective">${t('选修', 'Elective')}</span>
        <span class="muted small">${t('香港时间', 'Hong Kong time')}</span>
      </div>
    </div>
    <div class="archive-week-grid">${weekdays.map(day => {
      const slots = byDay.get(day).sort((a, b) =>
        a.meeting.start.localeCompare(b.meeting.start) || a.course.code.localeCompare(b.course.code) || a.section.id.localeCompare(b.section.id));
      return `<section class="archive-day${day > 5 ? ' archive-weekend' : ''}" aria-labelledby="archive-day-${day}">
        <h3 id="archive-day-${day}">${weekday(day)}</h3>
        ${slots.length ? `<ul>${slots.map(item => dayCard(item, context)).join('')}</ul>` :
          `<p class="archive-day-empty">${t('无常规班次', 'No weekly sections')}</p>`}
      </section>`;
    }).join('')}</div>
  </section>`;
}

const timeDate = (date, esc) => `<time datetime="${esc(date)}">${esc(date)}</time>`;

function meetingDetails(meeting, { t, esc, weekday }) {
  const dates = meeting.dates;
  const period = dates?.length ? dates.map(date => timeDate(date, esc)).join(' · ') :
    [meeting.firstDate, meeting.lastDate].filter((date, i, all) => date && all.indexOf(date) === i)
      .map(date => timeDate(date, esc)).join(' – ');
  const exclusions = meeting.excludedDates?.map(date => timeDate(date, esc)).join(' · ');
  return `<li><strong>${weekday(meeting.day)} · ${timeRange(meeting, esc)}</strong>
    ${period ? `<p>${period}</p>` : ''}
    ${exclusions ? `<p>${t('停课或另行安排', 'No regular class on')} ${exclusions}</p>` : ''}
  </li>`;
}

function eventDetails({ event, section, course }, { t, esc, venue }, includeCourse = false) {
  const eventTitle = eventNames[event.kind] || ['特别安排', 'Special session'];
  const place = placeOf(event, t, venue);
  return `<li class="archive-dated-event">
    <div><strong>${timeDate(event.date, esc)} · ${timeRange(event, esc)}</strong>
      ${includeCourse ? `<span>${esc(titleOf(course, t))} · ${esc(section.id)}</span>` : ''}
    </div>
    <span class="tag ${event.kind === 'exam' ? 'warn' : ''}">${t(...eventTitle)}</span>
    ${place ? `<span class="archive-event-place">${esc(place)}</span>` : ''}
  </li>`;
}

function datedEvents(events, context) {
  const { t } = context;
  if (!events.length) return '';
  return `<section class="archive-dated panel" aria-labelledby="archive-dated-title">
    <h2 id="archive-dated-title">${t('特定日期安排', 'Dated sessions and exams')}</h2>
    <ul>${events.sort((a, b) => a.event.date.localeCompare(b.event.date) ||
      a.event.start.localeCompare(b.event.start) || a.course.code.localeCompare(b.course.code))
      .map(item => eventDetails(item, context, true)).join('')}</ul>
  </section>`;
}

function courseDetails(courses, context) {
  const { t, esc, venue } = context;
  return `<section class="archive-course-list" aria-labelledby="archive-course-list-title">
    <h2 id="archive-course-list-title">${t('课程与班次', 'Courses and class sections')}</h2>
    ${courses.map(course => {
      const title = titleOf(course, t);
      return `<details class="archive-course panel" id="${esc(detailId(course))}">
        <summary><span class="code">${esc(course.code)}</span><span class="archive-course-title">${esc(title)}</span>
          <span class="tag ${course.kind === 'required' ? 'required' : 'elective'}">${course.kind === 'required' ? t('必修', 'Required') : t('选修', 'Elective')}</span>
        </summary>
        ${title !== course.title ? `<p class="archive-course-english muted" lang="en">${esc(course.title)}</p>` : ''}
        ${course.credits != null ? `<p class="archive-course-credits muted">${t(`${course.credits} 学分`, `${course.credits} credits`)}</p>` : ''}
        <ul class="archive-course-sections">${course.sections.map(section => {
          const place = placeOf(section, t, venue);
          return `<li class="archive-course-section">
            <div class="archive-course-section-title"><strong>${esc(section.id)}</strong>
              ${section.teacher ? `<span>${esc(section.teacher)}</span>` : ''}
              ${place ? `<span>${esc(place)}</span>` : ''}
            </div>
            ${section.meetings.length ? `<ul class="archive-meeting-details">${section.meetings.map(meeting => meetingDetails(meeting, context)).join('')}</ul>` : ''}
            ${section.events.length ? `<ul class="archive-section-events">${section.events.map(event => eventDetails({ event, section, course }, context)).join('')}</ul>` : ''}
            ${!section.meetings.length && !section.events.length ? `<p class="muted">${t('上课时间待确认', 'Schedule pending')}</p>` : ''}
          </li>`;
        }).join('')}</ul>
      </details>`;
    }).join('')}
  </section>`;
}

function archiveSources({ t, esc, year, term }) {
  const { status, asOf, sources = [] } = year.terms[term] || {};
  return `<aside class="archive-sources" aria-labelledby="archive-sources-title">
    <h2 id="archive-sources-title">${t('课表来源', 'Timetable sources')}</h2>
    <p>${status === 'planned' ?
      t(`按项目办公室发布的 ${asOf || ''} 版春季开课清单整理，实际开课安排可能调整。`,
        `Based on the programme office’s Spring course offering list (${asOf || 'published version'}). The schedule is subject to change.`) :
      t('按该学年开课安排整理。实际选课以学校最新公布的信息为准。', 'Compiled from the published schedule for this academic year. Refer to the university’s latest timetable when enrolling.')}</p>
    ${sources.length ? `<ul>${sources.map(({ zh, en, url }) => `<li>${/^https:\/\//i.test(url) ?
      `<a class="text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t(zh, en))}</a>` :
      esc(t(zh, en))}</li>`).join('')}</ul>` : ''}
  </aside>`;
}

export function renderPublicArchive({ t, esc, archive = [], year: yearKey, term: preferredTerm, half: preferredHalf, venue, weekday }) {
  const year = archive.find(item => item.key === yearKey) || archive[0];
  const introduction = `<div class="archive-intro page-intro">
    <h1>${t('往届参考课表', 'Reference timetables')}</h1>
    <p>${t('按学期查看港科大 MSBA 全日制的课程、上课时间和地点。', 'Explore HKUST MSBA full-time courses, class times, and locations by term.')}</p>
  </div>`;
  if (!year) return introduction + `<p class="empty">${t('暂无可查看的课表。', 'No reference timetables are available yet.')}</p>`;

  const availableTerms = Object.keys(termNames).filter(item => Object.hasOwn(year.terms, item));
  const term = availableTerms.includes(preferredTerm) ? preferredTerm : availableTerms[0];
  const half = String(preferredHalf) === '2' ? '2' : '1';
  const courses = year.offerings.filter(item => item.term === term && (item.half === 0 || item.half === Number(half)));
  const meetings = [];
  const events = [];
  let sectionCount = 0;
  for (const course of courses) {
    for (const section of course.sections) {
      sectionCount++;
      for (const meeting of section.meetings) meetings.push({ course, section, meeting });
      for (const event of section.events) events.push({ course, section, event });
    }
  }

  const termStatus = year.terms[term]?.status;
  const context = { t, esc, venue, weekday, year, term, half, availableTerms, years: archive };
  return `<section class="public-archive">
    ${introduction}${archiveControls(context)}
    <div class="archive-snapshot">
      <p>${t(`${courses.length} 门课程 · ${sectionCount} 个班次`, `${courses.length} ${courses.length === 1 ? 'course' : 'courses'} · ${sectionCount} class ${sectionCount === 1 ? 'section' : 'sections'}`)}</p>
      ${termStatus === 'planned' ? `<span class="tag warn">${t('拟开课安排', 'Provisional schedule')}</span>` : ''}
    </div>
    ${courses.length ? `${weekGrid(meetings, context)}${datedEvents(events, context)}${courseDetails(courses, context)}` :
      `<p class="empty">${t('这个阶段暂无课表记录。', 'There are no timetable records for this period.')}</p>`}
    ${archiveSources(context)}
  </section>`;
}
