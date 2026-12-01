export const reviewEditorTopics = [
  { key: 'content', zh: '课程内容', en: 'Course content' },
  { key: 'flexibility', zh: '上课自由度', en: 'Class flexibility' },
  { key: 'assessment', zh: '考核标准', en: 'Assessment criteria' },
  { key: 'teaching', zh: '授课质量', en: 'Teaching quality' },
];

function inlineMarkdown(text, esc) {
  const tokens = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\(([^\s)]+)\)/g;
  let html = '';
  let cursor = 0;
  for (const match of text.matchAll(tokens)) {
    html += esc(text.slice(cursor, match.index));
    const [token, code, strong, emphasis, linkText, linkUrl] = match;
    if (code !== undefined) html += `<code>${esc(code)}</code>`;
    else if (strong !== undefined) html += `<strong>${esc(strong)}</strong>`;
    else if (emphasis !== undefined) html += `<em>${esc(emphasis)}</em>`;
    else if (/^https?:\/\//i.test(linkUrl)) {
      html += `<a href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer nofollow ugc">${esc(linkText)}</a>`;
    } else html += esc(token);
    cursor = match.index + token.length;
  }
  return html + esc(text.slice(cursor));
}

export function renderReviewMarkdown(text, esc) {
  const blocks = [];
  let lines = [];
  let tag = 'p';
  function flush() {
    if (lines.length === 0) return;
    const content = lines.map(line => inlineMarkdown(line, esc));
    blocks.push(tag === 'p'
      ? `<p>${content.join('<br>')}</p>`
      : `<${tag}>${content.map(line => `<li>${line}</li>`).join('')}</${tag}>`);
    lines = [];
    tag = 'p';
  }

  for (const input of String(text ?? '').split(/\r\n?|\n/)) {
    const line = input.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      const level = Math.min(heading[1].length + 2, 6);
      blocks.push(`<h${level}>${inlineMarkdown(heading[2], esc)}</h${level}>`);
      continue;
    }
    const bullet = /^[*+-]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    const lineTag = bullet ? 'ul' : numbered ? 'ol' : 'p';
    if (lineTag !== tag) flush();
    tag = lineTag;
    lines.push(bullet?.[1] ?? numbered?.[1] ?? line);
  }
  flush();
  return blocks.join('');
}

export function renderReviewEditor({
  t, esc, course, courses = [], terms = [], sections = course?.sections ?? [], review, draft,
  instructorName, weekday = () => '', assessments = {}, allowCourseChange = false, editHref = '',
  backHref = '#/reviews', backLabel = t('返回同学点评', 'Back to reviews'),
  bodyMin = 10, bodyLimit = 1600, isOffline = false, courseTerm = course?.term, termLabel,
}) {
  const fields = draft ?? review ?? {};
  const option = ({ value, label }, selected) =>
    `<option value="${esc(value)}"${String(value) === String(selected ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
  const sectionList = sections.map(section => ({
    value: section.value ?? section.id,
    label: section.label ?? [section.id, weekday(section.day), section.start].filter(Boolean).join(' · '),
  }));
  const instructors = instructorName || [...new Set(sections.map(section => section.teacher).filter(Boolean))].join(' · ');
  const courseKey = course?.key ?? course?.code ?? fields.code ?? '';
  const courseOptions = courses.map(item => ({
    value: item.value ?? item.key ?? item.code,
    label: item.label ?? `${item.code} · ${item.title}`,
  }));
  const termOptions = terms.length ? terms : [{ value: courseTerm ?? '', label: termLabel ?? courseTerm ?? t('请先选择课程', 'Choose a course first') }];
  const termValue = courseTerm ?? termOptions[0].value;
  const scale = Array.from({ length: 5 }, (_, i) => ({ value: i + 1, label: i + 1 }));
  const optional = selected => option({ value: '', label: t('不填写', 'Leave blank') }, selected);
  const title = review ? t('编辑点评', 'Edit review') : t('写课程点评', 'Write a course review');
  const submitLabel = review ? t('保存修改', 'Save changes') : isOffline ? t('保存点评', 'Save review') : t('发布点评', 'Post review');
  const body = fields.body ?? '';
  const emptyPreview = t('输入点评后，这里会显示预览。', 'Your review preview will appear here.');
  const characterCount = Array.from(String(body).trim()).length;
  const structuredFieldsFilled = fields.workload != null || fields.difficulty != null || Boolean(fields.assessment);

  return `<section class="review-editor" aria-labelledby="review-editor-title">
    <a class="review-editor-back" href="${esc(backHref)}"><span aria-hidden="true">←</span> ${esc(backLabel)}</a>
    <div class="review-editor-heading">
      <h1 id="review-editor-title">${esc(title)}</h1>
      <p class="muted">${esc(isOffline ? t('点评保存在当前浏览器，显示为匿名同学。', 'Reviews are saved on this browser and shown anonymously.') : t('请点评你修读过的课程。你的点评将匿名显示。', 'Review a course you have taken. Your review appears anonymously.'))}</p>
    </div>
    <form id="review-form" data-id="${esc(review?.id)}" data-code="${esc(courseKey)}">
      <div class="review-editor-details">
        ${course ? `<div class="review-editor-course">
          <span class="code">${esc(course.code)}</span>
          <h2>${esc(course.title)}</h2>
          <p>${t('授课教师', 'Instructor')} <span id="review-editor-instructor">${esc(instructors || t('课表未列教师', 'Instructor not listed'))}</span></p>
        </div>` : ''}
        <fieldset class="review-editor-rating">
          <legend>${t('总体评分', 'Overall rating')}</legend>
          <div class="review-editor-stars">
            ${scale.map(({ value }) => `<label class="review-editor-star">
              <input type="radio" name="rating" value="${value}" aria-label="${esc(t(`${value} 星`, `${value} ${value === 1 ? 'star' : 'stars'}`))}"${value === 1 ? ' required' : ''}${Number(fields.rating) === value ? ' checked' : ''}>
              <span aria-hidden="true" class="review-star-empty">☆</span><span aria-hidden="true" class="review-star-filled">★</span>
            </label>`).join('')}
          </div>
        </fieldset>
        <div class="review-editor-fields">
          ${!course || allowCourseChange ? `<label class="field">${t('课程', 'Course')}
            <select id="form-course" name="code" required>${option({ value: '', label: t('选择课程', 'Choose a course') }, courseKey)}${courseOptions.map(item => option(item, courseKey)).join('')}</select>
          </label>` : `<input type="hidden" name="code" value="${esc(courseKey)}">`}
          <label class="field">${t('学期', 'Term')}
            <select id="form-term" name="term"${course ? ' required' : ' disabled'}>${termOptions.map(item => option(item, termValue)).join('')}</select>
          </label>
          <label class="field">${t('班次（选填）', 'Section (optional)')}
            <select id="form-section" name="section"${course ? '' : ' disabled'}>${option({ value: '', label: t('不显示班次', 'Hide section') }, fields.section)}${sectionList.map(item => option(item, fields.section)).join('')}</select>
          </label>
          <div class="field">
            <label for="review-grade">${t('成绩（选填）', 'Grade (optional)')}</label>
            <input id="review-grade" name="grade" maxlength="64" value="${esc(fields.grade)}" placeholder="${esc(t('例如 A、92、W', 'e.g. A, 92, W'))}" aria-describedby="review-grade-hint">
            <span id="review-grade-hint" class="review-editor-grade-hint">${t('填写后会随匿名点评展示。', 'If entered, your grade appears with your anonymous review.')}</span>
          </div>
        </div>
        ${editHref ? `<p class="muted">${t('你已经点评过这门课程。', 'You already reviewed this course.')} <a class="text-link" href="${esc(editHref)}">${t('编辑已有点评', 'Edit your existing review')}</a></p>` : ''}
        <details class="review-editor-extra"${structuredFieldsFilled ? ' open' : ''}>
          <summary>${t('补充修读信息（选填）', 'Additional course details (optional)')}</summary>
          <div class="review-editor-fields">
            <label class="field">${t('每周课外小时', 'Hours outside class per week')}<input type="number" name="workload" inputmode="numeric" min="0" max="40" step="1" value="${esc(fields.workload)}"></label>
            <label class="field">${t('课程难度', 'Difficulty')}<select name="difficulty">${optional(fields.difficulty)}${scale.map(item => option(item, fields.difficulty)).join('')}</select></label>
            <label class="field">${t('主要考核', 'Main assessment')}<select name="assessment">${optional(fields.assessment)}${Object.entries(assessments).map(([value, label]) => option({ value, label: Array.isArray(label) ? t(...label) : label }, fields.assessment)).join('')}</select></label>
          </div>
        </details>
      </div>
      <section class="review-editor-writing" aria-labelledby="review-writing-title">
        <div class="review-editor-writing-heading">
          <h2 id="review-writing-title">${t('点评内容', 'Review')}</h2>
          <span class="muted small">${t('支持 Markdown', 'Markdown supported')}</span>
        </div>
        <div class="review-editor-topics" role="group" aria-label="${t('插入点评主题', 'Insert a review topic')}">
          ${reviewEditorTopics.map(({ key, zh, en }) => {
            const label = t(zh, en);
            return `<button type="button" class="review-editor-topic" data-action="review-insert-template" data-topic="${key}" data-template="${esc(`## ${label}`)}"><span aria-hidden="true">+</span> ${esc(label)}</button>`;
          }).join('')}
        </div>
        <div class="review-editor-panes">
          <div class="review-editor-input-pane">
            <label for="review-body">${t('编辑', 'Editor')}</label>
            <textarea id="review-body" name="body" required aria-describedby="review-count-hint review-character-count" placeholder="${esc(t('说说课堂讲了什么、课程怎么考核，以及你最想提醒同学的事。', 'Describe what the course covered, how it was assessed, and what you wish you had known.'))}">${esc(body)}</textarea>
          </div>
          <div class="review-editor-preview-pane">
            <h3>${t('预览', 'Preview')}</h3>
            <div id="review-preview" class="review-markdown" data-empty="${esc(emptyPreview)}">${renderReviewMarkdown(body, esc) || `<p class="muted">${esc(emptyPreview)}</p>`}</div>
          </div>
        </div>
        <div class="review-editor-count">
          <span id="review-count-hint" class="muted small">${t(`至少 ${bodyMin} 字`, `At least ${bodyMin} characters`)}</span>
          <span id="review-character-count" class="muted small" data-limit="${bodyLimit}" data-min="${bodyMin}">${characterCount} / ${bodyLimit}</span>
        </div>
      </section>
      <p id="review-error" class="form-error" role="alert" hidden></p>
      <div class="review-editor-actions">
        <a class="button secondary" href="${esc(backHref)}">${t('取消', 'Cancel')}</a>
        <button id="review-submit" type="submit" class="button"${editHref ? ' disabled' : ''}>${esc(submitLabel)}</button>
      </div>
    </form>
  </section>`;
}
