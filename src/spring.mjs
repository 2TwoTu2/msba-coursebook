export const springNotes = [
  {
    zh: '春季课程、班次和上课日期来自项目办公室《Course Offering List (Spring Term 2026/27)》，版本日期为 2026 年 10 月 27 日，安排可能调整。',
    en: 'Spring courses, sections and dates come from the program office’s Course Offering List (Spring Term 2026/27), dated 27 October 2026. Arrangements are subject to change.',
  },
  {
    zh: '项目清单列出春季前半段的两门必修课及两个半学期的选修课。选修名额、每段应选门数和讲师待确认。',
    en: 'The list includes two required courses in Spring I and electives in both parts. Elective quotas, the number of electives to take in each part, and instructors are pending.',
  },
  {
    zh: '标 * 的日期为原表注明的考试或展示，已用该项活动替换对应班次的常规上课时段。其余日期按原表列为普通上课。',
    en: 'Dates marked * are exams or presentations shown in the source. Each listed event replaces the regular meeting for its section. Other dates follow the regular schedule shown in the source.',
  },
  {
    zh: '标 ^ 的 MScLH / LH 是观塘 MSc Learning Hub，地址为观塘 The Millennity 第 1 座 31 楼。标 TBC 的教室或场地有待确认。',
    en: 'MScLH / LH, marked ^, refers to the MSc Learning Hub at 31/F, Tower 1, The Millennity, Kwun Tong. Rooms or venues marked TBC are pending.',
  },
  {
    zh: '标 $ 的 MGMT5984 和 MGMT5985 须一并选修。按项目通知，选择此组合的同学需在选课问卷末尾上传 CV，由任课老师审核 CV 后决定录取。',
    en: 'MGMT5984 and MGMT5985, marked $, must be taken together. Students applying for the pair submit a CV at the end of the registration survey. The instructor reviews CVs and selects students for enrollment.',
  },
  {
    zh: '学分参考学校课程目录及官方课表。ISOM6670H/I/J/K 为新开专题课，具体学分待确认。',
    en: 'Credits are based on HKUST’s course catalog and official class schedules. Credits for the new special topics ISOM6670H/I/J/K are pending.',
  },
  {
    zh: 'ISOM6670I 按原表的 (M) 标记排上午课，其余日期排晚上课。原表给出的教室为 Learning Hub Classroom 1 或 2。',
    en: 'For ISOM6670I, dates marked (M) are morning sessions. The other dates are evening sessions. The source lists Learning Hub Classroom 1 or 2.',
  },
]

const mainCampus = (room) => ({ campus: 'clear-water-bay', room })
const learningHub = (room) => ({ campus: 'kwun-tong', room, sourceSymbol: '^' })
const lskRoomTbc = { ...mainCampus('LSK（教室待确认）'), roomEn: 'LSK (room TBC)' }
const hubRoom1 = learningHub('Learning Hub Classroom 1')
const hubRoom2 = learningHub('Learning Hub Classroom 2')
const hubRoom1or2 = { ...learningHub('Learning Hub Classroom 1 或 2'), roomEn: 'Learning Hub Classroom 1 or 2' }

const springDate = (month, day) => `2027-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
const springDates = (month, ...days) => days.map((day) => springDate(month, day))

const firstMonday = [...springDates(1, 25), ...springDates(2, 1, 15, 22), ...springDates(3, 1, 8, 15)]
const firstTuesday = [...springDates(1, 26), ...springDates(2, 2, 16, 23), ...springDates(3, 2, 9, 16)]
const firstWednesday = [...springDates(1, 27), ...springDates(2, 3, 17, 24), ...springDates(3, 3, 10, 17, 24)]
const firstThursday = [...springDates(1, 28), ...springDates(2, 4, 18, 25), ...springDates(3, 4, 11, 18, 25)]
const firstFriday = [...springDates(1, 29), ...springDates(2, 5, 12, 19, 26), ...springDates(3, 5, 12)]
const firstSaturday = [...springDates(1, 23, 30), ...springDates(2, 13, 20, 27), ...springDates(3, 6, 13, 20)]

const secondMonday = [...springDates(4, 12, 19, 26), ...springDates(5, 3, 10, 17, 24)]
const secondTuesday = [...springDates(4, 6, 13, 20, 27), ...springDates(5, 4, 11, 18, 25)]
const secondWednesday = [...springDates(4, 7, 14, 21, 28), ...springDates(5, 5, 12, 19, 26)]
const secondThursday = [...springDates(4, 8, 15, 22, 29), ...springDates(5, 6, 13, 20, 27)]
const secondFriday = [...springDates(4, 9, 16, 23, 30), ...springDates(5, 7, 14, 21, 28)]
const secondSaturday = [...springDates(4, 3, 10, 17, 24), ...springDates(5, 1, 8, 15, 22)]
const deepLearningSaturday = [...springDates(4, 3, 10, 17, 24), ...springDates(5, 8, 15, 22, 29)]

function section(id, { day, start, end, dates, venue }, events = []) {
  return {
    id, teacher: '', day, start, end, dates,
    firstDate: dates[0], lastDate: dates.at(-1),
    ...venue, events,
  }
}

const examWithoutVenue = {
  kind: 'exam', start: '19:00', end: '22:20', campus: null, sourceSymbol: '*',
  room: '考试地点待确认', roomEn: 'Exam venue TBC',
  note: '原表未为考试单列考场。', noteEn: 'The source does not list a separate exam venue.',
}

const highDimExam = { ...examWithoutVenue, date: springDate(3, 23) }
const decisionAnalyticsExam = { ...examWithoutVenue, date: springDate(3, 22) }
const socialMediaExam = { ...examWithoutVenue, date: springDate(3, 19) }
const managementPresentation = {
  kind: 'presentation', date: springDate(3, 20), start: '19:00', end: '22:20',
  room: '展示地点待确认', roomEn: 'Presentation venue TBC', campus: null, sourceSymbol: '*',
}
const bigDataTechnologiesExam = {
  kind: 'exam', date: springDate(5, 29), start: '09:30', end: '12:50',
  room: '考试地点待确认', roomEn: 'Exam venue TBC', campus: null, sourceSymbol: '*',
}

const consultingNote = '须同时选择 MGMT5984 和 MGMT5985。选课问卷末尾需上传 CV，由任课老师审核后决定录取。'
const consultingNoteEn = 'Take MGMT5984 and MGMT5985 together. Submit a CV at the end of the registration survey for the instructor to review and decide enrollment.'

const intensiveEvenings = [...springDates(4, 6, 8, 9), springDate(5, 21)]
const intensiveMornings = [...springDates(4, 10, 11), ...springDates(5, 22, 23)]
const intensiveSessions = [
  ...intensiveEvenings.map((date) => ({ kind: 'class', date, start: '19:00', end: '22:20', ...hubRoom1or2 })),
  ...intensiveMornings.map((date) => ({ kind: 'class', date, start: '09:30', end: '12:50', ...hubRoom1or2, sourceSymbol: '(M)' })),
].sort((first, second) => first.date.localeCompare(second.date))

export const springCourses = [
  {
    code: 'ISOM5535', title: 'High Dimensional Statistics with Business Applications', kind: 'required', half: 1, credits: 2,
    prerequisites: ['ISOM5510'],
    sections: [
      section('L1', { day: 2, start: '09:00', end: '12:20', dates: firstTuesday, venue: mainCampus('LSK-2003') }, [highDimExam]),
      section('L2', { day: 2, start: '19:00', end: '22:20', dates: [...firstTuesday, springDate(3, 23)], venue: mainCampus('LSK-2003') }),
      section('L3', { day: 1, start: '19:00', end: '22:20', dates: firstMonday, venue: mainCampus('LSK-2003') }, [highDimExam]),
    ],
  },
  {
    code: 'ISOM5715', title: 'Decision Analytics', kind: 'required', half: 1, credits: 2,
    sections: [
      section('L1', { day: 1, start: '14:00', end: '17:20', dates: firstMonday, venue: mainCampus('LSK-2001') }, [decisionAnalyticsExam]),
      section('L2', { day: 1, start: '19:00', end: '22:20', dates: [...firstMonday, springDate(3, 22)], venue: mainCampus('LSK-2001') }),
      section('L3', { day: 2, start: '19:00', end: '22:20', dates: firstTuesday, venue: mainCampus('LSK-2001') }, [decisionAnalyticsExam]),
    ],
  },
  {
    code: 'ISOM5330', title: 'Financial Technology for Business Professionals', kind: 'elective', half: 1, credits: 2,
    sections: [section('L2', { day: 6, start: '09:30', end: '12:50', dates: firstSaturday, venue: lskRoomTbc })],
  },
  {
    code: 'ISOM5580', title: 'Practical AI for Business', kind: 'elective', half: 1, credits: 2,
    sections: [section('L1', { day: 3, start: '19:00', end: '22:20', dates: firstWednesday, venue: mainCampus('LSK-2001') })],
  },
  {
    code: 'ISOM5640', title: 'Social Media and Network Analysis', kind: 'elective', half: 1, credits: 2,
    prerequisites: ['ISOM5510'],
    sections: [
      section('L1', { day: 5, start: '14:15', end: '17:35', dates: firstFriday, venue: hubRoom1 }, [socialMediaExam]),
      section('L2', { day: 5, start: '19:00', end: '22:20', dates: [...firstFriday, springDate(3, 19)], venue: hubRoom1 }),
    ],
  },
  {
    code: 'ISOM6670K', title: 'Dragon’s Den AI – Designing Your Next Venture', kind: 'elective', half: 1, credits: null,
    sections: [section('L1', { day: 6, start: '14:15', end: '17:35', dates: firstSaturday, venue: lskRoomTbc })],
  },
  {
    code: 'MGMT5760', title: 'Management Consulting', kind: 'elective', half: 1, credits: 2,
    sections: [section('L1', { day: 5, start: '19:00', end: '22:20', dates: firstFriday, venue: hubRoom2 }, [managementPresentation])],
  },
  {
    code: 'MGMT5984', title: 'Strategy Consulting Analytics and Operations Consulting Analytics', kind: 'elective', half: 1, credits: 2,
    requiresTogether: ['MGMT5985'], sourceSymbol: '$', note: consultingNote, noteEn: consultingNoteEn,
    sections: [
      section('L1', { day: 4, start: '14:15', end: '17:35', dates: firstThursday, venue: hubRoom2 }),
      section('L2', { day: 4, start: '19:00', end: '22:20', dates: firstThursday, venue: hubRoom2 }),
    ],
  },
  {
    code: 'ISOM5170', title: 'Big Data Technologies', kind: 'elective', half: 2, credits: 2,
    sections: [section('L1', { day: 1, start: '19:00', end: '22:20', dates: secondMonday, venue: mainCampus('LSK-G003') }, [bigDataTechnologiesExam])],
  },
  {
    code: 'ISOM5240', title: 'Deep Learning Business Applications with Python', kind: 'elective', half: 2, credits: 2,
    sections: [section('L1', { day: 6, start: '14:15', end: '17:35', dates: deepLearningSaturday, venue: lskRoomTbc })],
  },
  {
    code: 'ISOM5250', title: 'Business Modeling with VBA', kind: 'elective', half: 2, credits: 2,
    sections: [section('L1', { day: 3, start: '19:00', end: '22:20', dates: secondWednesday, venue: mainCampus('LSK-2001') })],
  },
  {
    code: 'ISOM5320', title: 'Digital Business and Web Analytics', kind: 'elective', half: 2, credits: 2,
    sections: [section('L1', { day: 2, start: '19:00', end: '22:20', dates: secondTuesday, venue: mainCampus('LSK-G003') })],
  },
  {
    code: 'MGMT5985', title: 'Strategic Analytics Implementation', kind: 'elective', half: 2, credits: 2,
    prerequisites: ['MGMT5984'], requiresTogether: ['MGMT5984'], sourceSymbol: '$', note: consultingNote, noteEn: consultingNoteEn,
    sections: [
      section('L1', { day: 4, start: '14:15', end: '17:35', dates: secondThursday, venue: hubRoom1 }),
      section('L2', { day: 4, start: '19:00', end: '22:20', dates: secondThursday, venue: hubRoom1 }),
    ],
  },
  {
    code: 'MARK5380', title: 'Mastering D2C Marketing', kind: 'elective', half: 2, credits: 2,
    sections: [section('L1', { day: 6, start: '09:15', end: '12:35', dates: secondSaturday, venue: lskRoomTbc })],
  },
  {
    code: 'ISOM6010C', title: 'Blockchain Technology & Web3 Business Applications', kind: 'elective', half: 2, credits: 2,
    creditsSource: 'https://w5.ab.ust.hk/wcq/cgi-bin/2530/subject/ISOM',
    sections: [section('L3', { day: 3, start: '19:00', end: '22:20', dates: secondWednesday, venue: mainCampus('LSK-2003') })],
  },
  {
    code: 'ISOM6670H', title: 'Entrepreneurship in the Age of AI', kind: 'elective', half: 2, credits: null,
    sections: [section('L1', { day: 6, start: '14:15', end: '17:35', dates: secondSaturday, venue: lskRoomTbc })],
  },
  {
    code: 'ISOM6670I', title: 'Agentic AI for Marketing, Supply Chains & Intelligent Business Processes', kind: 'elective', half: 2, credits: null,
    format: 'intensive',
    sections: [{
      id: 'L1', teacher: '', day: null, start: null, end: null,
      ...hubRoom1or2,
      dates: [], meetings: [], events: intensiveSessions,
      note: '集中授课，(M) 表示上午 09:30–12:50，其余场次为晚上 19:00–22:20。',
      noteEn: 'Intensive schedule. Dates marked (M) meet from 09:30 to 12:50. The other dates meet from 19:00 to 22:20.',
    }],
  },
  {
    code: 'ISOM6670J', title: 'Data-Driven Decision Analytics in Financial Markets', kind: 'elective', half: 2, credits: null,
    sections: [section('L1', { day: 5, start: '19:00', end: '22:20', dates: secondFriday, venue: mainCampus('LSK-2003') })],
  },
].map((course) => ({ ...course, term: 'spring' }))
