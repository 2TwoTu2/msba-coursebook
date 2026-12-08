import { catalogSources, courses, facultyProfiles } from './catalog.mjs';

function publicMeeting({ day, start, end, firstDate, lastDate, dates, excludedDates, campus, room, roomEn }) {
  return { day, start, end, firstDate, lastDate, dates, excludedDates, campus, room, roomEn };
}

function publicEvent({ kind, date, start, end, campus, room, roomEn }) {
  return { kind, date, start, end, campus, room, roomEn };
}

function publicSection(section) {
  const { id, teacher, campus, room, roomEn, events } = section;
  return {
    id,
    teacher: facultyProfiles[teacher]?.name || teacher,
    campus,
    room,
    roomEn,
    meetings: (section.meetings ?? [section])
      .filter(({ day, start, end }) => day >= 1 && day <= 7 && start && end > start)
      .map(publicMeeting),
    events: (events ?? []).map(publicEvent),
  };
}

function publicOffering({ key, code, title, titleZh, kind, term, half, credits, sections }) {
  return { key, code, title, titleZh, kind, term, half, credits, sections: sections.map(publicSection) };
}

// The public archive exposes only the selected cohort’s timetable fields.
export const publicArchive = [{
  key: '2026-27',
  label: '2026–27',
  terms: {
    fall: {
      status: 'reference',
      sources: [
        { zh: '港科大秋季课表 · ISOM', en: 'HKUST fall timetable · ISOM', url: catalogSources.isomSchedule },
        { zh: '港科大秋季课表 · MGMT', en: 'HKUST fall timetable · MGMT', url: catalogSources.managementSchedule },
      ],
    },
    spring: {
      status: 'planned',
      asOf: '2026-10-27',
      sources: [
        { zh: '港科大 MSBA 课程目录', en: 'HKUST MSBA program catalog', url: catalogSources.programCatalog },
      ],
    },
  },
  offerings: courses.map(publicOffering),
}];
