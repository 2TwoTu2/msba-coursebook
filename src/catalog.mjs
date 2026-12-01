import { springCourses, springNotes } from './spring.mjs';
import { courseDescriptions, msbaCurriculum } from './course-descriptions.mjs';
export { facultyProfiles, msbaFacultyDirectory } from './faculty.mjs';

export const locations = {
  'clear-water-bay': {
    name: '清水湾校区',
    short: '清水湾',
    address: 'Lee Shau Kee Business Building, HKUST, Clear Water Bay, Kowloon, Hong Kong',
  },
  'kwun-tong': {
    name: '观塘 MSc Learning Hub',
    short: '观塘',
    address: '31/F, Tower 1, The Millennity, 98 How Ming Street, Kwun Tong, Hong Kong',
  },
  admiralty: {
    name: '金钟 Business School Central',
    short: '金钟',
    address: '4/F, United Centre, 95 Queensway, Admiralty, Hong Kong (MTR Exit D)',
  },
}

export const catalogSources = {
  isomSchedule: 'https://w5.ab.ust.hk/wcq/cgi-bin/2610/subject/ISOM',
  managementSchedule: 'https://w5.ab.ust.hk/wcq/cgi-bin/2610/subject/MGMT',
  curriculum: msbaCurriculum,
  programCatalog: 'https://prog-crs.hkust.edu.hk/pgprog/2026-27/msc-ba',
  isomCatalog: 'https://prog-crs.hkust.edu.hk/pgcourse/2026-27/ISOM',
  managementCatalog: 'https://prog-crs.hkust.edu.hk/pgcourse/2026-27/MGMT',
}

export const catalogNotes = [
  { zh: '秋季课程与选修规则依据 2026–27 全日制秋季选课通知。班次和活动与港科大 Class Schedule & Quota 核对，学分参考港科大研究生课程目录。', en: 'The 2026–27 Full-time Fall selection notice supplied the course list and elective rule. Sections and events were checked against Class Schedule & Quota, and credits use the postgraduate catalog.' },
  { zh: '课程简介根据 MSBA 课程官网整理。官网未单独介绍的新开专题课依据项目办公室的春季开课清单。', en: 'Course summaries are based on the MSBA curriculum page. The program office’s Spring offering list covers new special topics that have no separate description on the curriculum page.' },
  { zh: "ISOM5610 L1 在截图中被裁切，由官方课表补齐。", en: "ISOM5610 L1 was cropped from the screenshots and recovered from the official timetable." },
  { zh: "ISOM5270 L3–L5 的选课通知写 12 月 18 日，官方课表列出 12 月 14 日 19:00–22:20、Lecture Theater A。这里采用官方课表，正式考试请核对 SIS。", en: "The selection notice lists December 18 for ISOM5270 L3\u2013L5. This site uses the official slot on December 14, 19:00\u201322:20, in Lecture Theater A. Check SIS for the confirmed exam." },
  { zh: "ISOM5650 L1 的选课通知误写 2025 年，官方课表列出 2026 年 12 月 16 日 19:00–22:20、Learning Hub Classroom 1。L2 的通知未另列考试。", en: "The ISOM5650 L1 notice shows 2025. The official schedule lists December 16, 2026, 19:00\u201322:20, in Learning Hub Classroom 1. The L2 notice gives no separate exam." },
  ...springNotes,
]

const clearWaterBay = (room) => ({ campus: 'clear-water-bay', room })
const learningHubRoom3 = { campus: 'kwun-tong', room: 'Learning Hub Classroom 3' }
const businessSchoolCentral = { campus: 'admiralty', room: 'Business School Central' }

const projectManagementExam = {
  kind: 'exam', date: '2026-10-16', start: '19:00', end: '22:20',
  ...clearWaterBay('Lecture Theater A'),
}
const dataAnalysisExam = { kind: 'exam', date: '2026-10-17', start: '09:00', end: '12:20' }
const businessModelingExam = { kind: 'exam', date: '2026-10-12', start: '19:00', end: '22:20' }
const bigDataExam = {
  kind: 'exam', date: '2026-12-14', start: '19:00', end: '22:20',
  ...clearWaterBay('Lecture Theater A'),
  note: '选课通知写 12 月 18 日，官方课表列为 12 月 14 日。正式考试请核对 SIS。',
  noteEn: 'The notice lists December 18. The official timetable lists December 14. Check SIS for the confirmed exam.',
}
const businessAnalyticsInRExam = { kind: 'exam', date: '2026-12-19', start: '14:00', end: '17:20' }

const fallCourses = [
  {
    code: 'ISOM5460', title: 'Project Management', kind: 'required', half: 1, credits: 2,
    teacher: 'Jeevan Jaisingh',
    titleZh: '项目管理',
    sections: [
      {
        id: 'L1', day: 2, start: '14:15', end: '17:35', ...learningHubRoom3,
        firstDate: '2026-08-25', lastDate: '2026-10-06', excludedDates: ['2026-09-15'],
        events: [
          { kind: 'lab', date: '2026-09-18', start: '19:00', end: '22:20', ...clearWaterBay('LSK G021'), note: '第 4 次课的实验。', noteEn: 'Lab session for lecture 4.' },
          projectManagementExam,
        ],
      },
      {
        id: 'L2', day: 4, start: '19:00', end: '22:20', ...clearWaterBay('LSK G001'),
        firstDate: '2026-08-27', lastDate: '2026-10-08', excludedDates: ['2026-09-17'],
        events: [
          { kind: 'lab', date: '2026-09-17', start: '19:00', end: '22:20', ...clearWaterBay('LSK G021'), note: '第 4 次课的实验。', noteEn: 'Lab session for lecture 4.' },
          projectManagementExam,
        ],
      },
      {
        id: 'L3', day: 5, start: '14:15', end: '17:35', ...learningHubRoom3,
        firstDate: '2026-08-28', lastDate: '2026-10-09', excludedDates: ['2026-09-18'],
        events: [
          { kind: 'lab', date: '2026-09-18', start: '13:00', end: '16:20', ...clearWaterBay('LSK G021'), note: '第 4 次课的实验。', noteEn: 'Lab session for lecture 4.' },
          projectManagementExam,
        ],
      },
    ],
  },
  {
    code: 'ISOM5510', title: 'Data Analysis', kind: 'required', half: 1, credits: 2,
    teacher: 'Lucy Xia',
    titleZh: '数据分析',
    sections: [
      { id: 'L1', day: 2, start: '19:00', end: '22:20', ...clearWaterBay('LSK 2003'), firstDate: '2026-08-25', lastDate: '2026-10-06', events: [{ ...dataAnalysisExam, ...clearWaterBay('Lecture Theater J') }] },
      { id: 'L2', day: 3, start: '19:00', end: '22:20', ...clearWaterBay('LSK 2003'), firstDate: '2026-08-26', lastDate: '2026-10-07', events: [{ ...dataAnalysisExam, ...clearWaterBay('Lecture Theater F') }] },
      { id: 'L3', day: 6, start: '09:00', end: '12:20', ...clearWaterBay('LSK G003'), firstDate: '2026-08-29', lastDate: '2026-10-10', events: [{ ...dataAnalysisExam, ...clearWaterBay('Lecture Theaters J / F'), note: '官方课表列出两个考场，个人考场请核对 SIS。', noteEn: 'Two rooms are listed. Check your assigned room in SIS.' }] },
    ],
  },
  {
    code: 'ISOM5620', title: 'Visual Analytics for Business Decisions', kind: 'required', half: 1, credits: 2,
    teacher: 'Xinyu Sun',
    titleZh: '商业决策可视化分析',
    sections: [
      { id: 'L1', day: 3, start: '14:00', end: '17:20', ...businessSchoolCentral, firstDate: '2026-08-26', lastDate: '2026-10-14', events: [] },
      { id: 'L2', day: 3, start: '19:00', end: '22:20', ...businessSchoolCentral, firstDate: '2026-08-26', lastDate: '2026-10-14', events: [] },
      { id: 'L3', day: 6, start: '14:00', end: '17:20', ...clearWaterBay('LSK G003'), firstDate: '2026-08-29', lastDate: '2026-10-17', events: [] },
    ],
  },
  {
    code: 'ISOM5810', title: 'Business Modeling and Optimization', kind: 'required', half: 1, credits: 2,
    teacher: 'Hongtao Zhang',
    titleZh: '商业建模与优化',
    sections: [
      { id: 'L1', day: 1, start: '19:00', end: '22:20', ...clearWaterBay('LSK G021'), firstDate: '2026-08-24', lastDate: '2026-10-12', excludedDates: ['2026-10-12'], events: [{ ...businessModelingExam, ...clearWaterBay('LSK G021') }] },
      { id: 'L2', day: 3, start: '09:00', end: '12:20', ...clearWaterBay('LSK G021'), firstDate: '2026-08-26', lastDate: '2026-10-07', events: [{ ...businessModelingExam, ...clearWaterBay('LSK G010') }] },
      { id: 'L3', day: 1, start: '09:00', end: '12:20', ...clearWaterBay('LSK G021'), firstDate: '2026-08-24', lastDate: '2026-10-05', events: [{ ...businessModelingExam, ...clearWaterBay('LSK G005') }] },
    ],
  },
  {
    code: 'ISOM5610', title: 'Introduction to Business Analytics', kind: 'required', half: 2, credits: 2,
    teacher: 'Kris Pan Baoqian',
    titleZh: '商业分析导论',
    prerequisites: ['ISOM5510'],
    sections: [
      { id: 'L1', day: 2, start: '09:30', end: '12:50', ...learningHubRoom3, firstDate: '2026-10-27', lastDate: '2026-12-15', events: [], note: '班次来自港科大官方课表。' },
      { id: 'L2', day: 2, start: '14:00', end: '17:20', ...learningHubRoom3, firstDate: '2026-10-27', lastDate: '2026-12-15', events: [] },
      { id: 'L3', day: 6, start: '09:00', end: '12:20', ...clearWaterBay('LSK G003'), firstDate: '2026-10-31', lastDate: '2026-12-19', events: [] },
    ],
  },
  {
    code: 'ISOM5270', title: 'Big Data Analytics', kind: 'required', half: 2, credits: 2,
    teacher: 'Carlos Fernandez-Loria',
    titleZh: '大数据分析',
    sections: [
      { id: 'L3', day: 4, start: '09:30', end: '12:50', ...learningHubRoom3, firstDate: '2026-10-29', lastDate: '2026-12-10', events: [bigDataExam] },
      { id: 'L4', day: 5, start: '14:00', end: '17:20', ...clearWaterBay('LSK G001'), firstDate: '2026-10-30', lastDate: '2026-12-11', events: [bigDataExam] },
      { id: 'L5', day: 5, start: '19:00', end: '22:20', ...clearWaterBay('LSK G001'), firstDate: '2026-10-30', lastDate: '2026-12-11', events: [bigDataExam] },
    ],
  },
  {
    code: 'ISOM5630', title: 'Business Analytics in R', kind: 'elective', half: 2, credits: 2,
    teacher: 'Xinghua Zheng',
    titleZh: 'R 商业分析',
    prerequisites: ['ISOM5510'],
    sections: [
      { id: 'L1', day: 1, start: '09:00', end: '12:20', ...learningHubRoom3, firstDate: '2026-10-26', lastDate: '2026-12-07', events: [{ ...businessAnalyticsInRExam, ...clearWaterBay('Lecture Theater B') }] },
      { id: 'L2', day: 1, start: '19:00', end: '22:20', ...clearWaterBay('LSK 2001'), firstDate: '2026-10-26', lastDate: '2026-12-07', events: [{ ...businessAnalyticsInRExam, ...clearWaterBay('Lecture Theater C') }] },
    ],
  },
  {
    code: 'ISOM5650', title: 'Learning Statistics with Python', kind: 'elective', half: 2, credits: 2,
    teacher: 'Xuhu Wan',
    titleZh: 'Python 统计学习',
    sections: [
      {
        id: 'L1', day: 3, start: '14:15', end: '17:35', ...learningHubRoom3,
        firstDate: '2026-10-28', lastDate: '2026-12-09',
        events: [{
          kind: 'exam', date: '2026-12-16', start: '19:00', end: '22:20', campus: 'kwun-tong',
          room: 'Learning Hub Classroom 1', note: '日期和教室按 2026–27 官方课表，选课通知的年份有误。', noteEn: 'Date and room follow the official 2026–27 schedule.',
        }],
      },
      { id: 'L2', day: 3, start: '19:00', end: '22:20', ...learningHubRoom3, firstDate: '2026-10-28', lastDate: '2026-12-16', events: [] },
    ],
  },
  {
    code: 'ISOM5580', title: 'Practical AI for Business', kind: 'elective', half: 2, credits: 2,
    teacher: 'Joon Nak Choi',
    titleZh: '商业 AI 实践',
    sections: [
      { id: 'L2', day: 4, start: '14:15', end: '17:35', ...learningHubRoom3, firstDate: '2026-10-29', lastDate: '2026-12-17', events: [] },
      { id: 'L3', day: 4, start: '19:00', end: '22:20', ...learningHubRoom3, firstDate: '2026-10-29', lastDate: '2026-12-17', events: [] },
    ],
  },
  {
    code: 'MGMT5760', title: 'Management Consulting', kind: 'elective', half: 2, credits: 2,
    teacher: 'Christopher Doran',
    titleZh: '管理咨询',
    sections: [
      { id: 'L1', day: 2, start: '19:00', end: '22:20', ...learningHubRoom3, firstDate: '2026-10-27', lastDate: '2026-12-15', events: [] },
    ],
  },
].map(({ teacher, sections, ...course }) => ({
  ...course,
  term: 'fall',
  sections: sections.map((section) => ({ teacher, ...section })),
}))

// Keep Fall keys so existing bookmarks, plans and reviews still work.
export const courses = [...fallCourses, ...springCourses].map(course => ({
  ...course,
  ...courseDescriptions[course.code],
  key: course.term === 'spring' ? `SPRING-${course.code}` : course.code,
}));
