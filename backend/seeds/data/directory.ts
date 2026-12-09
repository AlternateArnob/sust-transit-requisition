// Departments and offices (Part 1 §16.1, extended by Requirements v3 §4). Names are exact-match
// routing keys: a requisition keeps the department name it was filed under. A short code is how a
// CSV row can name a unit without its full spelling.

export interface DepartmentSeed {
  name: string;
  school: string;
  shortCode?: string;
}

export const DEPARTMENT_SEEDS: readonly DepartmentSeed[] = [
  { name: "Architecture", school: "School of Applied Sciences and Technology" },
  {
    name: "Chemical Engineering and Polymer Science",
    school: "School of Applied Sciences and Technology",
  },
  {
    name: "Civil and Environmental Engineering",
    school: "School of Applied Sciences and Technology",
  },
  {
    name: "Computer Science and Engineering",
    school: "School of Applied Sciences and Technology",
    shortCode: "CSE",
  },
  {
    name: "Electrical and Electronic Engineering",
    school: "School of Applied Sciences and Technology",
  },
  {
    name: "Food Engineering and Tea Technology",
    school: "School of Applied Sciences and Technology",
  },
  {
    name: "Industrial and Production Engineering",
    school: "School of Applied Sciences and Technology",
  },
  { name: "Mechanical Engineering", school: "School of Applied Sciences and Technology" },
  { name: "Petroleum and Mining Engineering", school: "School of Applied Sciences and Technology" },
  { name: "Biochemistry and Molecular Biology", school: "School of Life Sciences" },
  { name: "Genetic Engineering and Biotechnology", school: "School of Life Sciences" },
  { name: "Chemistry", school: "School of Physical Sciences" },
  { name: "Geography and Environment", school: "School of Physical Sciences" },
  { name: "Mathematics", school: "School of Physical Sciences" },
  { name: "Oceanography", school: "School of Physical Sciences" },
  { name: "Physics", school: "School of Physical Sciences" },
  { name: "Statistics", school: "School of Physical Sciences" },
  { name: "Anthropology", school: "School of Social Sciences" },
  { name: "Bangla", school: "School of Social Sciences" },
  { name: "Economics", school: "School of Social Sciences" },
  { name: "English", school: "School of Social Sciences" },
  { name: "Political Studies", school: "School of Social Sciences" },
  { name: "Public Administration", school: "School of Social Sciences" },
  { name: "Sociology", school: "School of Social Sciences" },
  { name: "Social Work", school: "School of Social Sciences" },
  {
    name: "Forestry and Environmental Science",
    school: "School of Agriculture and Mineral Sciences",
  },
  { name: "Business Administration", school: "School of Management & Business Administration" },
  // The Institute of Information and Communication Technology is both an Office (below) and a
  // Department, with the same name and the same short code (a code is unique per kind).
  {
    name: "Institute of Information and Communication Technology",
    school: "Institute of Information and Communication Technology",
    shortCode: "IICT",
  },
];

export const OFFICE_SEEDS: readonly string[] = [
  "Office of the Vice Chancellor",
  "Office of the Pro Vice Chancellor",
  "Office of the Treasurer",
  "Office of the Registrar",
  "Office of the Controller of Examinations",
  "Office of the Proctor",
  "Office of the Director of Accounts",
  "Office of the Director of Planning and Development",
  "Office of the Chief Engineer",
  "Office of the Physical Education",
  "Office of the Director, Students' Counseling and Guidance",
  "Office of the Transport Administrator",
  "Central Library",
  "Medical Centre",
  "Office of the Inspector of Colleges",
  "Institute of Information and Communication Technology",
];

/** Short codes of offices, by name (departments carry theirs in `DEPARTMENT_SEEDS`). */
export const OFFICE_SHORT_CODES: Readonly<Record<string, string>> = {
  "Institute of Information and Communication Technology": "IICT",
};

/** Descriptive titles for Teachers and Officers; they never grant authority (Requirements v3 §4.3). */
export const DESIGNATION_SEEDS: readonly string[] = [
  "Professor",
  "Associate Professor",
  "Assistant Professor",
  "Lecturer",
  "Programmer",
  "Assistant Registrar",
  "Assistant Librarian",
  "Assistant Maintenance Engineer",
  "Director",
  "Professor & Head",
];
