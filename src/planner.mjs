import { courses, locations } from './catalog.mjs';
import { translate } from './i18n.mjs';

const courseKey = course => course.key ?? course.code;
const courseTerm = course => course.term ?? 'fall';
const courseIndex = new Map(courses.map(course => [courseKey(course), course]));

const copy = translate;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function weekday(day, lang, short = false) {
  const en = short ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] :
    ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const zh = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  return copy(lang, zh[day - 1] ?? '—', en[day - 1] ?? '—');
}

function termName(term, lang) {
  return term === 'spring' ? copy(lang, '春季', 'Spring') : copy(lang, '秋季', 'Fall');
}

function halfName(half, term, lang) {
  const spring = term === 'spring';
  if (half === 0) return spring ? copy(lang, '春季全学期', 'Full spring term') : copy(lang, '秋季全学期', 'Full fall term');
  if (half === 1) return spring ? copy(lang, '春季前半学期', 'First half of spring') : copy(lang, '秋季前半学期', 'First half of fall');
  return spring ? copy(lang, '春季后半学期', 'Second half of spring') : copy(lang, '秋季后半学期', 'Second half of fall');
}

function locationName(campus, lang) {
  const english = {
    'clear-water-bay': 'Clear Water Bay',
    'kwun-tong': 'Kwun Tong',
    'admiralty': 'Admiralty',
  };
  return copy(lang, locations[campus]?.short ?? campus ?? '', english[campus] ?? campus ?? '');
}

function toMinutes(time) {
  const match = /^(\d{2}):(\d{2})$/.exec(time ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

function overlaps(a, b) {
  return toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);
}

function timetableOrder(a, b) {
  return a.course.half - b.course.half ||
    (a.section.day ?? 8) - (b.section.day ?? 8) ||
    toMinutes(a.section.start) - toMinutes(b.section.start) ||
    a.course.code.localeCompare(b.course.code);
}

function selectedSections(plan, term) {
  return Object.entries(plan ?? {}).flatMap(([key, sectionId]) => {
    const course = courseIndex.get(key);
    if (!course || (term && courseTerm(course) !== term)) return [];
    const section = course?.sections.find(item => item.id === sectionId);
    return section ? [{ course, section }] : [];
  }).sort(timetableOrder);
}

function weeklyMeetings(section) {
  return (section.meetings ?? [section]).filter(meeting =>
    Number.isInteger(meeting.day) && meeting.day >= 1 && meeting.day <= 7 &&
    Number.isFinite(toMinutes(meeting.start)) && toMinutes(meeting.start) < toMinutes(meeting.end));
}

function datedEvents(item) {
  return (item.section.events ?? []).filter(event => /^\d{4}-\d{2}-\d{2}$/.test(event.date ?? ''));
}

function dateDay(date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function meetsOn(meeting, date) {
  return dateDay(date) === meeting.day &&
    (!meeting.dates || meeting.dates.includes(date)) &&
    (!meeting.firstDate || meeting.firstDate <= date) &&
    (!meeting.lastDate || date <= meeting.lastDate) &&
    !meeting.excludedDates?.includes(date);
}

function verifiedMeeting(meeting) {
  return Boolean(meeting.dates || (meeting.firstDate && meeting.lastDate));
}

function weeklyOverlap(left, right, samePeriod) {
  if (left.day !== right.day || !overlaps(left, right)) return null;
  if ((!verifiedMeeting(left) || !verifiedMeeting(right)) && !samePeriod) return null;
  const explicit = left.dates ?? right.dates;
  if (explicit) {
    const dates = explicit.filter(date => meetsOn(left, date) && meetsOn(right, date));
    return dates.length ? { dates } : null;
  }
  if (!verifiedMeeting(left) || !verifiedMeeting(right)) return {};
  const first = new Date(`${[left.firstDate, right.firstDate].sort().at(-1)}T00:00:00Z`);
  const end = new Date(`${[left.lastDate, right.lastDate].sort()[0]}T00:00:00Z`);
  const shift = (left.day - dateDay(first.toISOString().slice(0, 10)) + 7) % 7;
  first.setUTCDate(first.getUTCDate() + shift);
  for (const cursor = first; cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 7)) {
    const date = cursor.toISOString().slice(0, 10);
    if (meetsOn(left, date) && meetsOn(right, date)) return {};
  }
  return null;
}

function findConflicts(plan, term) {
  const selected = selectedSections(plan, term);
  const conflicts = [];
  for (const [index, left] of selected.entries()) {
    for (const right of selected.slice(index + 1)) {
      const samePeriod = courseTerm(left.course) === courseTerm(right.course) &&
        (left.course.half === right.course.half || left.course.half === 0 || right.course.half === 0);
      const leftDates = datedEvents(left);
      const rightDates = datedEvents(right);
      const leftMeetings = weeklyMeetings(left.section);
      const rightMeetings = weeklyMeetings(right.section);
      for (const meeting of leftMeetings) {
        for (const otherMeeting of rightMeetings) {
          const overlap = weeklyOverlap(meeting, otherMeeting, samePeriod);
          if (overlap) conflicts.push({ type: 'weekly', left, right, day: meeting.day, meeting, otherMeeting, ...overlap });
        }
      }
      for (const event of leftDates) {
        for (const other of rightDates) {
          if (event.date === other.date && overlaps(event, other)) {
            conflicts.push({ type: 'dated', left, right, date: event.date, event, other });
          }
        }
      }
      for (const [fixed, regular, events, meetings] of [
        [left, right, leftDates, rightMeetings],
        [right, left, rightDates, leftMeetings],
      ]) {
        for (const meeting of meetings) {
          const verified = verifiedMeeting(meeting);
          if (!verified && !samePeriod) continue;
          for (const event of events) {
            if (meetsOn(meeting, event.date) && overlaps(event, meeting)) {
              conflicts.push({ type: verified ? 'dated-weekly' : 'possible', left: fixed, right: regular, date: event.date, event, meeting });
            }
          }
        }
      }
    }
  }
  const order = { dated: 0, 'dated-weekly': 1, weekly: 2, possible: 3 };
  return conflicts.sort((a, b) => order[a.type] - order[b.type] || (a.date ?? '').localeCompare(b.date ?? ''));
}

function plannerLocale(lang) {
  if (lang === 'en') return 'en-GB';
  return lang === 'zh-Hant' ? 'zh-HK' : 'zh-CN';
}

function dateLabel(date, lang) {
  return new Intl.DateTimeFormat(plannerLocale(lang), {
    month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

function dateRange(section, lang) {
  const first = section.dates?.[0] ?? section.firstDate;
  const last = section.dates?.at(-1) ?? section.lastDate;
  if (!first || !last) return '';
  const formatter = new Intl.DateTimeFormat(plannerLocale(lang), {
    month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  return formatter.formatRange(new Date(`${first}T00:00:00Z`), new Date(`${last}T00:00:00Z`));
}

function eventName(kind, lang) {
  const events = {
    lab: copy(lang, '实验课', 'Lab'),
    exam: copy(lang, '考试', 'Exam'),
    presentation: copy(lang, '汇报', 'Presentation'),
    class: copy(lang, '上课', 'Class'),
  };
  return events[kind] ?? copy(lang, '课程安排', 'Course event');
}

function timeLabel(meeting) {
  return `${escapeHtml(meeting.start)}–${escapeHtml(meeting.end)}`;
}

function roomName(meeting, lang) {
  return copy(lang, meeting.room ?? '', meeting.roomEn ?? meeting.room ?? '');
}

function courseLink(course, content) {
  return `<a class="pc-course-link" href="#/course/${encodeURIComponent(courseKey(course))}">${content}</a>`;
}

function emptyView({ title, description, action, url = '#/courses' }) {
  return `<div class="pc-empty">
    <div class="pc-empty-mark" aria-hidden="true"><span></span><span></span><span></span></div>
    <h2>${title}</h2>
    <p>${description}</p>
    ${action ? `<a class="pc-button pc-button-primary" href="${url}">${action}</a>` : ''}
  </div>`;
}

function planMetric(count, target, label, lang, exact = false) {
  const hasTarget = target != null;
  const status = count === target ? 'complete' : count > target && exact ? 'over' : 'pending';
  const statusText = status === 'complete' ? copy(lang, '已齐', 'Complete') :
    status === 'over' ? copy(lang, '超过要求', 'Above target') : copy(lang, '未选齐', 'Incomplete');
  return `<div class="pc-metric">
    <div class="pc-metric-label">${label}</div>
    <div class="pc-metric-value"><strong>${count}</strong>${hasTarget ? `<span> / ${target}</span>` : ''}</div>
    ${hasTarget ? `<span class="pc-status pc-status-${status}">${statusText}</span>` : ''}
  </div>`;
}

function conflictLabel(conflict, lang) {
  const left = `${escapeHtml(conflict.left.course.code)} ${escapeHtml(conflict.left.section.id)}`;
  const right = `${escapeHtml(conflict.right.course.code)} ${escapeHtml(conflict.right.section.id)}`;
  if (conflict.type === 'weekly') {
    const dates = conflict.dates?.map(date => dateLabel(date, lang)).join(copy(lang, '、', ', '));
    return `<strong>${left}</strong> · <strong>${right}</strong>
      <span>${weekday(conflict.day, lang)} ${timeLabel(conflict.meeting)} / ${timeLabel(conflict.otherMeeting)}</span>
      ${dates ? `<small class="pc-conflict-dates">${escapeHtml(dates)}</small>` : ''}`;
  }
  const date = escapeHtml(dateLabel(conflict.date, lang));
  const first = `${eventName(conflict.event.kind, lang)} ${timeLabel(conflict.event)}`;
  if (conflict.type === 'dated') {
    const second = `${eventName(conflict.other.kind, lang)} ${timeLabel(conflict.other)}`;
    return `<strong>${left}</strong> <span>${first}</span> · <strong>${right}</strong> <span>${second} · ${date}</span>`;
  }
  return `<strong>${left}</strong> <span>${first}</span> · <strong>${right}</strong>
    <span>${copy(lang, '常规上课', 'Scheduled class')} ${timeLabel(conflict.meeting)} · ${date}</span>`;
}

function renderConflicts(conflicts, lang) {
  if (!conflicts.length) {
    return `<div class="pc-notice pc-notice-good"><strong>${copy(lang, '已录入时段未发现冲突', 'No overlap in the recorded times')}</strong>
      <span>${copy(lang, '跨校区班次请另留通勤时间。', 'Allow travel time between campuses.')}</span></div>`;
  }
  return `<section class="pc-notice pc-notice-alert" aria-label="${copy(lang, '排课冲突', 'Schedule conflicts')}">
    <strong>${copy(lang, '请核对这些时段', 'Check these times')}</strong>
    <ul>${conflicts.map(conflict => `<li><span class="pc-conflict-type">${conflict.type === 'possible' ?
      copy(lang, '可能冲突', 'Possible overlap') : copy(lang, '时间冲突', 'Time overlap')}</span>
      <div>${conflictLabel(conflict, lang)}</div></li>`).join('')}</ul>
    ${conflicts.some(item => item.type === 'possible') ?
      `<span>${copy(lang, '可能冲突涉及单次安排和常规课程。请确认当天是否正常上课。', 'Possible overlaps pair a dated event with a recurring class. Confirm whether the class meets that day.')}</span>` : ''}
  </section>`;
}

function renderPlanRow({ course, section }, lang) {
  const meetings = weeklyMeetings(section);
  const places = meetings.length ? meetings : [section];
  const dates = [...new Set(meetings.flatMap(meeting => meeting.dates ?? []))].sort();
  const hasDatedClasses = (section.events ?? []).some(event => event.kind === 'class');
  return `<article class="pc-plan-row">
    <div class="pc-plan-time">${meetings.length ? meetings.map(meeting => {
      const range = dateRange(meeting, lang);
      return `<div><span>${weekday(meeting.day, lang)}</span><strong>${timeLabel(meeting)}</strong>${range ? `<small>${escapeHtml(range)}</small>` : ''}</div>`;
    }).join('') : `<span>${hasDatedClasses ? copy(lang, '见单次安排', 'See dated sessions') : copy(lang, '时间待公布', 'Time TBC')}</span>`}</div>
    <div class="pc-plan-course"><span class="pc-code">${escapeHtml(course.code)} · ${escapeHtml(section.id)}</span>
      <h3>${courseLink(course, escapeHtml(course.title))}</h3>
      ${(section.teacher ?? course.teacher) ? `<span>${escapeHtml(section.teacher ?? course.teacher)}</span>` : ''}</div>
    <div class="pc-plan-place">${places.map(meeting => `<div>
      <span>${escapeHtml(locationName(meeting.campus, lang))}</span><span>${escapeHtml(roomName(meeting, lang))}</span></div>`).join('')}</div>
    <button type="button" class="pc-icon-remove" data-action="plan-remove" data-code="${escapeHtml(courseKey(course))}"
      aria-label="${copy(lang, '移除', 'Remove')} ${escapeHtml(course.code)}">×</button>
    ${dates.length ? `<details class="pc-session-dates"><summary>${copy(lang, '查看上课日期', 'Show class dates')} (${dates.length})</summary>
      <div>${dates.map(date => `<time datetime="${escapeHtml(date)}">${escapeHtml(dateLabel(date, lang))}</time>`).join('')}</div></details>` : ''}
  </article>`;
}

function renderPlanHalf(half, term, selected, lang) {
  const items = selected.filter(item => item.course.half === half);
  return `<section class="pc-panel pc-plan-half">
    <header class="pc-panel-heading"><h2>${halfName(half, term, lang)}</h2>
      <span class="pc-count">${items.length} ${copy(lang, '门', items.length === 1 ? 'course' : 'courses')}</span>
    </header>
    ${items.length ? items.map(item => renderPlanRow(item, lang)).join('') :
      `<p class="pc-empty-inline">${copy(lang, '还没有添加这一阶段的班次。', 'No sections added for this period yet.')}</p>`}
  </section>`;
}

function renderEventList(selected, term, lang) {
  const events = selected.flatMap(item => datedEvents(item).map(event => ({ item, event })))
    .sort((a, b) => a.event.date.localeCompare(b.event.date) || a.event.start.localeCompare(b.event.start));
  const notes = selected.filter(({ section }) => section.note);
  return `<section class="pc-panel pc-events">
    <header class="pc-panel-heading">
      <h2>${term === 'spring' ? copy(lang, '单次安排', 'Dated sessions') : copy(lang, '实验与考试', 'Labs and exams')}</h2>
      <span class="pc-count">${events.length} ${copy(lang, '项', events.length === 1 ? 'event' : 'events')}</span>
    </header>
    ${events.length ? `<ol class="pc-event-list">${events.map(({ item: { course, section }, event }) => `
      <li>
        <div class="pc-event-date">${escapeHtml(dateLabel(event.date, lang))}</div>
        <div><span class="pc-code">${escapeHtml(course.code)} · ${escapeHtml(section.id)}</span>
          <div>${eventName(event.kind, lang)} · ${timeLabel(event)}${event.campus ? ` · ${escapeHtml(locationName(event.campus, lang))}` : ''}${event.room ? ` · ${escapeHtml(roomName(event, lang))}` : ''}</div>
          ${event.note ? `<p class="pc-event-note">${escapeHtml(copy(lang, event.note, event.noteEn ?? event.note))}</p>` : ''}
        </div>
      </li>`).join('')}</ol>` :
      `<p class="pc-empty-inline">${copy(lang, '计划里暂无独立标注日期的活动。', 'The selected sections have no separately dated events.')}</p>`}
    ${notes.length ? `<ul class="pc-note-list">${notes.map(({ course, section }) =>
      `<li><strong>${escapeHtml(course.code)} ${escapeHtml(section.id)}</strong> · ${escapeHtml(copy(lang, section.note, section.noteEn ?? section.note))}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function renderPairNotes(selected, lang) {
  const missing = selected.flatMap(({ course }) => (course.requiresTogether ?? [])
    .filter(code => !selected.some(item => item.course.code === code))
    .map(code => ({ course, other: courses.find(candidate => courseTerm(candidate) === courseTerm(course) && candidate.code === code), code })));
  if (!missing.length) return '';
  return `<section class="pc-notice pc-notice-alert" aria-label="${copy(lang, '配套课程', 'Paired courses')}">
    <strong>${copy(lang, '还需加入配套课程', 'Add the paired course')}</strong>
    <ul>${missing.map(({ course, other, code }) => `<li><div><strong>${escapeHtml(course.code)}</strong>
      ${copy(lang, '需与', 'must be taken with')}
      ${other ? courseLink(other, escapeHtml(other.code)) : escapeHtml(code)}
      ${copy(lang, '搭配选择。', '.')}</div></li>`).join('')}</ul></section>`;
}

function renderPlanner({ plan, lang = 'zh', term = 'fall' } = {}) {
  const selectedTerm = term === 'spring' ? 'spring' : 'fall';
  const spring = selectedTerm === 'spring';
  const selected = selectedSections(plan, selectedTerm);
  const termCourses = courses.filter(course => courseTerm(course) === selectedTerm);
  const halves = [1, 2, 0].filter(half => termCourses.some(course => course.half === half));
  const first = selected.filter(({ course }) => course.half === 1 && course.kind === 'required').length;
  const second = selected.filter(({ course }) => course.half === 2 && course.kind === 'required').length;
  const electives = selected.filter(({ course }) => course.kind === 'elective').length;
  const required = termCourses.filter(course => course.kind === 'required').length;
  const knownCredits = selected.reduce((total, { course }) => total + (course.credits ?? 0), 0);
  const creditLabel = selected.some(({ course }) => course.credits == null) ?
    copy(lang, '已知计划学分', 'Known planned credits') : copy(lang, '计划学分', 'Planned credits');
  const catalogPath = `#/courses/${selectedTerm}`;
  return `<div class="pc-page">
    <header class="pc-intro">
      <div><h1>${copy(lang, '我的计划', 'My plan')}</h1>
        <p>${copy(lang, '按学期选班，查看上课地点、单次安排和时间冲突。', 'Choose sections by term and check locations, dated sessions and overlaps.')}</p></div>
      ${selected.length ? `<div class="pc-actions"><a class="pc-button pc-button-primary" href="${catalogPath}">${copy(lang, '添加课程', 'Add courses')}</a>
        <button type="button" class="pc-button" data-action="plan-clear" data-value="${selectedTerm}">${copy(lang, '清空本学期', 'Clear this term')}</button></div>` : ''}
    </header>
    <div class="pc-term-switch" role="group" aria-label="${copy(lang, '课表学期', 'Plan term')}">
      ${['fall', 'spring'].map(value => `<button class="pc-button" type="button" data-action="plan-term" data-value="${value}" aria-pressed="${selectedTerm === value}">${termName(value, lang)}</button>`).join('')}
    </div>
    <div class="pc-metrics" aria-label="${copy(lang, '选课进度', 'Course selection progress')}">
      ${spring ? `${planMetric(selected.length - electives, required, copy(lang, '计划内必修', 'Required courses planned'), lang)}
      ${planMetric(electives, null, copy(lang, '计划内选修', 'Electives planned'), lang)}
      ${planMetric(knownCredits, null, creditLabel, lang)}` :
      `${planMetric(first, 4, copy(lang, '前半学期必修', 'First-half required'), lang)}
      ${planMetric(second, 2, copy(lang, '后半学期必修', 'Second-half required'), lang)}
      ${planMetric(electives, 2, copy(lang, '后半学期选修', 'Second-half electives'), lang, true)}`}
    </div>
    ${selected.length ? `${renderPairNotes(selected, lang)}${renderConflicts(findConflicts(plan, selectedTerm), lang)}
      <div class="pc-plan-layout">
        <div class="pc-plan-groups">${halves.map(half => renderPlanHalf(half, selectedTerm, selected, lang)).join('')}</div>
        ${renderEventList(selected, selectedTerm, lang)}
      </div>` : emptyView({
      title: copy(lang, '从一门课开始排', 'Start with one course'),
      description: copy(lang, '打开课程详情，挑一个班次加入计划。每门课保留一个班次，可随时替换。', 'Open a course and choose a section. You can change your section for each course at any time.'),
      action: copy(lang, '浏览课程', 'Browse courses'),
      url: catalogPath,
    })}
  </div>`;
}

function average(reviews, field) {
  const values = reviews.map(review => review[field]).filter(value => typeof value === 'number' && Number.isFinite(value));
  if (!values.length) return null;
  return { value: values.reduce((total, value) => total + value, 0) / values.length, count: values.length };
}

function assessmentSummary(reviews, lang) {
  const labels = {
    exam: copy(lang, '考试', 'Exams'),
    project: copy(lang, '项目', 'Projects'),
    mixed: copy(lang, '考试与项目', 'Exams and projects'),
    coursework: copy(lang, '平时作业', 'Coursework'),
    other: copy(lang, '其他', 'Other'),
  };
  const counts = Object.entries(labels)
    .map(([key, name]) => ({ name, count: reviews.filter(review => review.assessment === key).length }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count);
  if (!counts.length) return compareUnknown(lang);
  return `<ul class="pc-assessment">${counts.map(({ name, count }) =>
    `<li><span>${name}</span><span>${count} ${copy(lang, '条', count === 1 ? 'review' : 'reviews')}</span></li>`).join('')}</ul>`;
}

function compareUnknown(lang) {
  return `<span class="pc-unknown">${copy(lang, '暂无反馈', 'Awaiting reviews')}</span>`;
}

function averageCell(reviews, field, suffix, lang) {
  const metric = average(reviews, field);
  return metric ? `<strong class="pc-average">${metric.value.toFixed(1)}${suffix}</strong>
    <span class="pc-sample">${metric.count} ${copy(lang, '条反馈', metric.count === 1 ? 'review' : 'reviews')}</span>` : compareUnknown(lang);
}

function teacherCell(course) {
  return escapeHtml([...new Set(course.sections.map(section => section.teacher ?? course.teacher).filter(Boolean))].join(' / ')) || '—';
}

function sectionCell(course, lang) {
  return `<ul class="pc-compare-sections">${course.sections.map(section => {
    const meetings = weeklyMeetings(section);
    const datedClassCount = (section.events ?? []).filter(event => event.kind === 'class').length;
    return `<li><strong>${escapeHtml(section.id)}</strong>
      ${meetings.length ? meetings.map(meeting => `<div class="pc-compare-meeting">
        <span>${weekday(meeting.day, lang, true)} ${timeLabel(meeting)}</span>
        <span>${[locationName(meeting.campus, lang), roomName(meeting, lang)].filter(Boolean).map(escapeHtml).join(' · ')}</span>
      </div>`).join('') : `<div class="pc-compare-meeting">
        <span>${datedClassCount ? `${datedClassCount} ${copy(lang, '次单独排期', 'dated sessions')}` : copy(lang, '时间待公布', 'Time TBC')}</span>
        <span>${[locationName(section.campus, lang), roomName(section, lang)].filter(Boolean).map(escapeHtml).join(' · ')}</span>
      </div>`}
    </li>`;
  }).join('')}</ul>`;
}

function renderComparisonTable(selected, reviews, lang) {
  const reviewGroups = new Map(selected.map(course =>
    [courseKey(course), (reviews ?? []).filter(review => review.code === courseKey(course))]));
  const rows = [
    [copy(lang, '学期与性质', 'Term and type'), course => `${halfName(course.half, courseTerm(course), lang)} · ${
      course.kind === 'required' ? copy(lang, '必修', 'Required') : copy(lang, '选修', 'Elective')}`],
    [copy(lang, '学分', 'Credits'), course => course.credits ?? '—'],
    [copy(lang, '授课老师', 'Instructor'), teacherCell],
    [copy(lang, '班次', 'Sections'), course => sectionCell(course, lang)],
    [copy(lang, '综合评分', 'Rating'), course => averageCell(reviewGroups.get(courseKey(course)), 'rating', ' / 5', lang)],
    [copy(lang, '每周投入', 'Hours per week'), course => averageCell(reviewGroups.get(courseKey(course)), 'workload', copy(lang, ' 小时', ' h'), lang)],
    [copy(lang, '难度', 'Difficulty'), course => averageCell(reviewGroups.get(courseKey(course)), 'difficulty', ' / 5', lang)],
    [copy(lang, '考核方式', 'Assessment'), course => assessmentSummary(reviewGroups.get(courseKey(course)), lang)],
    [copy(lang, '课程内容', 'Course content'), course =>
      escapeHtml(copy(lang, course.descriptionZh ?? course.description ?? '', course.descriptionEn ?? course.description ?? '')) || '—'],
  ];
  return `<div class="pc-table-wrap" tabindex="0" role="region" aria-label="${copy(lang, '课程对比表，可横向滚动', 'Course comparison table, horizontally scrollable')}">
    <table class="pc-compare-table" data-course-count="${selected.length}">
      <thead><tr><th scope="col">${copy(lang, '对比项目', 'What to compare')}</th>
      ${selected.map(course => `<th scope="col"><div class="pc-compare-heading">
        <div><span class="pc-code">${escapeHtml(course.code)} · ${termName(courseTerm(course), lang)}</span>${courseLink(course, escapeHtml(course.title))}</div>
        <button type="button" class="pc-icon-remove" data-action="compare-toggle" data-code="${escapeHtml(courseKey(course))}"
          aria-label="${copy(lang, '移出对比', 'Remove from comparison')} ${escapeHtml(course.code)}">×</button>
      </div></th>`).join('')}</tr></thead>
      <tbody>${rows.map(([name, render]) => `<tr><th scope="row">${name}</th>${selected.map(course =>
        `<td>${render(course)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
  </div>`;
}

function renderCompareChoices(choices, lang) {
  return ['spring', 'fall'].map(term => {
    const options = choices.filter(course => courseTerm(course) === term);
    if (!options.length) return '';
    return `<section class="pc-pick-group">
      <h3>${termName(term, lang)}</h3>
      <div class="pc-pick-grid">${options.map(course => `<button type="button" class="pc-pick-course" data-action="compare-toggle" data-code="${escapeHtml(courseKey(course))}">
        <span><span class="pc-code">${escapeHtml(course.code)}</span><strong>${escapeHtml(course.title)}</strong></span>
        <span class="pc-plus" aria-hidden="true">+</span></button>`).join('')}</div>
    </section>`;
  }).join('');
}

function renderCompare({ compare, lang = 'zh', reviews = [] } = {}) {
  const selected = [...new Set(compare ?? [])].map(code => courseIndex.get(code)).filter(Boolean).slice(0, 3);
  const choices = courses.filter(course => !selected.includes(course));
  return `<div class="pc-page">
    <header class="pc-intro">
      <div><h1>${copy(lang, '课程对比', 'Compare courses')}</h1><p>${copy(lang, '并排查看班次、课程内容和同学反馈，最多比较三门课。', 'Compare sections, course content and student feedback side by side for up to three courses.')}</p></div>
      <span class="pc-compare-count">${selected.length} / 3 ${copy(lang, '门课程', 'courses')}</span>
    </header>
    ${selected.length ? renderComparisonTable(selected, reviews, lang) : emptyView({
      title: copy(lang, '挑出你纠结的课', 'Shortlist the courses you are considering'),
      description: copy(lang, '从下方添加课程，看看授课时间、内容和往届同学的实际体验。', 'Add courses below to compare their class times, topics and student experiences.'),
    })}
    ${selected.length < 3 ? `<section class="pc-panel pc-compare-picker">
      <header class="pc-panel-heading"><h2>${copy(lang, '添加课程对比', 'Add a course')}</h2>
      <a class="pc-course-link" href="#/courses">${copy(lang, '浏览全部', 'Browse all')}</a></header>
      ${renderCompareChoices(choices, lang)}
    </section>` : ''}
  </div>`;
}

export { findConflicts, renderPlanner, renderCompare };
