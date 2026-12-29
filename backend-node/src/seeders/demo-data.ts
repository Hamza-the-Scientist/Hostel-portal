export const STUDENT_DEMO_PASSWORD = 'Student@123';

export const DEMO_ADMIN = {
  email: 'admin@usindh.edu.pk',
  password: 'AdminPassword123!',
  name: 'Provost Office',
};

export interface DemoPersonSeed {
  key: string;
  firstName: string;
  lastName: string;
  fatherName: string;
  surname: string;
  cnic: string; // 13 digits; odd last digit = Male, even = Female
  rollNumber: string;
  email: string;
  phone: string;
  guardianPhone: string;
  guardianName: string;
  guardianCnic: string;
  guardianProfession: string;
  district: string;
  gender: 'Male' | 'Female';
  department: string;
  program: string;
  degreeType: 'BS' | 'MS';
  academicYear: number;
  semester: number;
  cgpa: number;
  cpn: number;
  admissionCategory: 'Merit' | 'SelfFinance' | 'Evening';
  dateOfBirth: string;
  address: string;
}

export interface DemoResidentSeed extends DemoPersonSeed {
  hostelName: string;
  roomPref: string;
}

export interface DemoApplicantSeed extends DemoPersonSeed {
  preferredHostels: string[];
}

export interface DemoBlockedSeed extends DemoPersonSeed {
  profileComplete: boolean;
  expectedResult: string;
}

export interface DemoUnregisteredSeed extends DemoPersonSeed {
  scenario: string;
}

// Group 1: 10 Existing Residents (5 Male, 5 Female)
export const DEMO_RESIDENTS: DemoResidentSeed[] = [
  {
    key: 'res-1',
    firstName: 'Kamran',
    lastName: 'Soomro',
    fatherName: 'Ghulam Nabi Soomro',
    surname: 'Soomro',
    cnic: '4130110001011',
    rollNumber: '2K22/CS/101',
    email: 'kamran.soomro@usindh.edu.pk',
    phone: '03011001011',
    guardianPhone: '03012001011',
    guardianName: 'Ghulam Nabi Soomro',
    guardianCnic: '41301-1100101-1',
    guardianProfession: 'Teacher',
    district: 'Dadu',
    gender: 'Male',
    department: 'Computer Science',
    program: 'BS Computer Science',
    degreeType: 'BS',
    academicYear: 3,
    semester: 5,
    cgpa: 3.45,
    cpn: 82.4,
    admissionCategory: 'Merit',
    dateOfBirth: '2003-04-12',
    address: 'Mohalla Station Road, Dadu',
    hostelName: 'Allama Iqbal Hostel',
    roomPref: 'R-201',
  },
  {
    key: 'res-2',
    firstName: 'Farhan',
    lastName: 'Mallah',
    fatherName: 'Muhammad Bux Mallah',
    surname: 'Mallah',
    cnic: '4130210001023',
    rollNumber: '2K22/IT/102',
    email: 'farhan.mallah@usindh.edu.pk',
    phone: '03011001023',
    guardianPhone: '03012001023',
    guardianName: 'Muhammad Bux Mallah',
    guardianCnic: '41302-1100102-3',
    guardianProfession: 'Farmer',
    district: 'Badin',
    gender: 'Male',
    department: 'Information Technology',
    program: 'BS Information Technology',
    degreeType: 'BS',
    academicYear: 3,
    semester: 6,
    cgpa: 3.31,
    cpn: 79.1,
    admissionCategory: 'Merit',
    dateOfBirth: '2003-07-19',
    address: 'Ward 4, Badin City',
    hostelName: 'Allama Iqbal Hostel',
    roomPref: 'R-202',
  },
  {
    key: 'res-3',
    firstName: 'Salman',
    lastName: 'Memom',
    fatherName: 'Abdul Razzaq Memon',
    surname: 'Memon',
    cnic: '4130310001035',
    rollNumber: '2K21/SE/103',
    email: 'salman.memon@usindh.edu.pk',
    phone: '03011001035',
    guardianPhone: '03012001035',
    guardianName: 'Abdul Razzaq Memon',
    guardianCnic: '41303-1100103-5',
    guardianProfession: 'Businessman',
    district: 'Thatta',
    gender: 'Male',
    department: 'Software Engineering',
    program: 'BS Software Engineering',
    degreeType: 'BS',
    academicYear: 4,
    semester: 7,
    cgpa: 3.62,
    cpn: 85.0,
    admissionCategory: 'Merit',
    dateOfBirth: '2002-09-03',
    address: 'Makli Road, Thatta',
    hostelName: 'Allama Iqbal Hostel',
    roomPref: 'R-203',
  },
  {
    key: 'res-4',
    firstName: 'Waqas',
    lastName: 'Bhutto',
    fatherName: 'Niaz Hussain Bhutto',
    surname: 'Bhutto',
    cnic: '4130410001047',
    rollNumber: '2K23/BBA/104',
    email: 'waqas.bhutto@usindh.edu.pk',
    phone: '03011001047',
    guardianPhone: '03012001047',
    guardianName: 'Niaz Hussain Bhutto',
    guardianCnic: '41304-1100104-7',
    guardianProfession: 'Govt Servant',
    district: 'Larkana',
    gender: 'Male',
    department: 'Business Administration',
    program: 'BBA (Hons)',
    degreeType: 'BS',
    academicYear: 2,
    semester: 3,
    cgpa: 3.18,
    cpn: 76.5,
    admissionCategory: 'Merit',
    dateOfBirth: '2004-01-25',
    address: 'Lahori Mohalla, Larkana',
    hostelName: 'Lal Shahbaz Hostel',
    roomPref: 'R-101',
  },
  {
    key: 'res-5',
    firstName: 'Imran',
    lastName: 'Khoso',
    fatherName: 'Ali Sher Khoso',
    surname: 'Khoso',
    cnic: '4130510001059',
    rollNumber: '2K23/EC/105',
    email: 'imran.khoso@usindh.edu.pk',
    phone: '03011001059',
    guardianPhone: '03012001059',
    guardianName: 'Ali Sher Khoso',
    guardianCnic: '41305-1100105-9',
    guardianProfession: 'Clerk',
    district: 'Sukkur',
    gender: 'Male',
    department: 'Economics',
    program: 'BS Economics',
    degreeType: 'BS',
    academicYear: 2,
    semester: 4,
    cgpa: 3.25,
    cpn: 77.8,
    admissionCategory: 'Merit',
    dateOfBirth: '2003-11-11',
    address: 'Minara Road, Sukkur',
    hostelName: 'Lal Shahbaz Hostel',
    roomPref: 'R-102',
  },
  {
    key: 'res-6',
    firstName: 'Hina',
    lastName: 'Talpur',
    fatherName: 'Mir Hassan Talpur',
    surname: 'Talpur',
    cnic: '4130610001062',
    rollNumber: '2K22/CS/106',
    email: 'hina.talpur@usindh.edu.pk',
    phone: '03021001062',
    guardianPhone: '03022001062',
    guardianName: 'Mir Hassan Talpur',
    guardianCnic: '41306-1100106-1',
    guardianProfession: 'Lecturer',
    district: 'Mirpurkhas',
    gender: 'Female',
    department: 'Computer Science',
    program: 'BS Computer Science',
    degreeType: 'BS',
    academicYear: 3,
    semester: 5,
    cgpa: 3.74,
    cpn: 87.2,
    admissionCategory: 'Merit',
    dateOfBirth: '2003-03-14',
    address: 'Satellite Town, Mirpurkhas',
    hostelName: 'Marvi Girls Hostel',
    roomPref: 'G-101',
  },
  {
    key: 'res-7',
    firstName: 'Sana',
    lastName: 'Laghari',
    fatherName: 'Sajjad Ali Laghari',
    surname: 'Laghari',
    cnic: '4130710001074',
    rollNumber: '2K23/IT/107',
    email: 'sana.laghari@usindh.edu.pk',
    phone: '03021001074',
    guardianPhone: '03022001074',
    guardianName: 'Sajjad Ali Laghari',
    guardianCnic: '41307-1100107-3',
    guardianProfession: 'Banker',
    district: 'Dadu',
    gender: 'Female',
    department: 'Information Technology',
    program: 'BS Information Technology',
    degreeType: 'BS',
    academicYear: 2,
    semester: 4,
    cgpa: 3.41,
    cpn: 81.0,
    admissionCategory: 'Merit',
    dateOfBirth: '2004-05-08',
    address: 'New Chowk, Dadu',
    hostelName: 'Marvi Girls Hostel',
    roomPref: 'G-102',
  },
  {
    key: 'res-8',
    firstName: 'Nadia',
    lastName: 'Junejo',
    fatherName: 'Tariq Aziz Junejo',
    surname: 'Junejo',
    cnic: '4130810001086',
    rollNumber: '2K21/EN/108',
    email: 'nadia.junejo@usindh.edu.pk',
    phone: '03021001086',
    guardianPhone: '03022001086',
    guardianName: 'Tariq Aziz Junejo',
    guardianCnic: '41308-1100108-5',
    guardianProfession: 'Engineer',
    district: 'Sanghar',
    gender: 'Female',
    department: 'English',
    program: 'BS English',
    degreeType: 'BS',
    academicYear: 4,
    semester: 7,
    cgpa: 3.55,
    cpn: 83.6,
    admissionCategory: 'Merit',
    dateOfBirth: '2002-08-21',
    address: 'Tando Adam Road, Sanghar',
    hostelName: 'Marvi Girls Hostel',
    roomPref: 'G-103',
  },
  {
    key: 'res-9',
    firstName: 'Mahnoor',
    lastName: 'Shaikh',
    fatherName: 'Imtiaz Ahmed Shaikh',
    surname: 'Shaikh',
    cnic: '4130910001098',
    rollNumber: '2K23/SE/109',
    email: 'mahnoor.shaikh@usindh.edu.pk',
    phone: '03021001098',
    guardianPhone: '03022001098',
    guardianName: 'Imtiaz Ahmed Shaikh',
    guardianCnic: '41309-1100109-7',
    guardianProfession: 'Doctor',
    district: 'Khairpur',
    gender: 'Female',
    department: 'Software Engineering',
    program: 'BS Software Engineering',
    degreeType: 'BS',
    academicYear: 2,
    semester: 3,
    cgpa: 3.68,
    cpn: 86.4,
    admissionCategory: 'Merit',
    dateOfBirth: '2004-02-17',
    address: 'Luqman Colony, Khairpur',
    hostelName: 'Undergraduate (U.G) Girls Hostel',
    roomPref: 'UG-101',
  },
  {
    key: 'res-10',
    firstName: 'Areeba',
    lastName: 'Qureshi',
    fatherName: 'Khalid Mehmood Qureshi',
    surname: 'Qureshi',
    cnic: '4130110001100',
    rollNumber: '2K22/BBA/110',
    email: 'areeba.qureshi@usindh.edu.pk',
    phone: '03021001100',
    guardianPhone: '03022001100',
    guardianName: 'Khalid Mehmood Qureshi',
    guardianCnic: '41301-1100110-1',
    guardianProfession: 'Advocate',
    district: 'Umerkot',
    gender: 'Female',
    department: 'Business Administration',
    program: 'BBA (Hons)',
    degreeType: 'BS',
    academicYear: 3,
    semester: 6,
    cgpa: 3.49,
    cpn: 82.9,
    admissionCategory: 'Merit',
    dateOfBirth: '2003-10-30',
    address: 'Main Bazaar, Umerkot',
    hostelName: 'Undergraduate (U.G) Girls Hostel',
    roomPref: 'UG-102',
  },
];

// Group 2: 28 Fee-Verified Applicants (14 Male, 14 Female) across 6 allowed districts:
// Dadu(8), Badin(6), Thatta(5), Mirpurkhas(4), Larkana(3), Sukkur(2)
export const DEMO_APPLICANTS: DemoApplicantSeed[] = [
  // Dadu (8: 4M, 4F)
  {
    key: 'app-1', firstName: 'Usman', lastName: 'Chandio', fatherName: 'Qurban Ali Chandio', surname: 'Chandio',
    cnic: '4130120002011', rollNumber: '2K25/CS/201', email: 'usman.chandio@usindh.edu.pk',
    phone: '03032002011', guardianPhone: '03033002011', guardianName: 'Qurban Ali Chandio', guardianCnic: '41301-2200201-1', guardianProfession: 'Teacher',
    district: 'Dadu', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.80, cpn: 91.50, admissionCategory: 'Merit', dateOfBirth: '2006-02-10', address: 'Johi Road, Dadu',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-2', firstName: 'Bilal', lastName: 'Panhwar', fatherName: 'Roshan Ali Panhwar', surname: 'Panhwar',
    cnic: '4130220002023', rollNumber: '2K25/IT/202', email: 'bilal.panhwar@usindh.edu.pk',
    phone: '03032002023', guardianPhone: '03033002023', guardianName: 'Roshan Ali Panhwar', guardianCnic: '41302-2200202-3', guardianProfession: 'Farmer',
    district: 'Dadu', gender: 'Male', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.55, cpn: 84.50, admissionCategory: 'Merit', dateOfBirth: '2006-03-18', address: 'Mehar Town, Dadu',
    preferredHostels: ['Allama Iqbal Hostel', 'Shaheed Zulfiqar Ali Bhutto Hostel'],
  },
  {
    key: 'app-3', firstName: 'Saad', lastName: 'Kalhoro', fatherName: 'Mumtaz Ali Kalhoro', surname: 'Kalhoro',
    cnic: '4130320002035', rollNumber: '2K25/SE/203', email: 'saad.kalhoro@usindh.edu.pk',
    phone: '03032002035', guardianPhone: '03033002035', guardianName: 'Mumtaz Ali Kalhoro', guardianCnic: '41303-2200203-5', guardianProfession: 'Shopkeeper',
    district: 'Dadu', gender: 'Male', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.30, cpn: 78.25, admissionCategory: 'SelfFinance', dateOfBirth: '2006-05-09', address: 'K.N. Shah, Dadu',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-4', firstName: 'Hamid', lastName: 'Jatoi', fatherName: 'Ashraf Ali Jatoi', surname: 'Jatoi',
    cnic: '4130420002047', rollNumber: '2K25/EC/204', email: 'hamid.jatoi@usindh.edu.pk',
    phone: '03032002047', guardianPhone: '03033002047', guardianName: 'Ashraf Ali Jatoi', guardianCnic: '41304-2200204-7', guardianProfession: 'Govt Servant',
    district: 'Dadu', gender: 'Male', department: 'Economics', program: 'BS Economics', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 2.95, cpn: 63.40, admissionCategory: 'Merit', dateOfBirth: '2006-07-12', address: 'Sita Road, Dadu',
    preferredHostels: ['Lal Shahbaz Hostel', 'Allama Iqbal Hostel'],
  },
  {
    key: 'app-5', firstName: 'Iqra', lastName: 'Solangi', fatherName: 'Mehboob Ali Solangi', surname: 'Solangi',
    cnic: '4130520002052', rollNumber: '2K25/CS/205', email: 'iqra.solangi@usindh.edu.pk',
    phone: '03042002052', guardianPhone: '03043002052', guardianName: 'Mehboob Ali Solangi', guardianCnic: '41305-2200205-1', guardianProfession: 'Lecturer',
    district: 'Dadu', gender: 'Female', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.72, cpn: 89.20, admissionCategory: 'Merit', dateOfBirth: '2006-01-22', address: 'College Road, Dadu',
    preferredHostels: ['Marvi Girls Hostel', 'Undergraduate (U.G) Girls Hostel'],
  },
  {
    key: 'app-6', firstName: 'Amna', lastName: 'Bughio', fatherName: 'Sikandar Ali Bughio', surname: 'Bughio',
    cnic: '4130620002064', rollNumber: '2K25/IT/206', email: 'amna.bughio@usindh.edu.pk',
    phone: '03042002064', guardianPhone: '03043002064', guardianName: 'Sikandar Ali Bughio', guardianCnic: '41306-2200206-3', guardianProfession: 'Banker',
    district: 'Dadu', gender: 'Female', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.48, cpn: 84.50, admissionCategory: 'Merit', dateOfBirth: '2006-04-04', address: 'Main Chowk, Dadu',
    preferredHostels: ['Marvi Girls Hostel', 'Postgraduate (P.G) Girls Hostel'],
  },
  {
    key: 'app-7', firstName: 'Fiza', lastName: 'Magsi', fatherName: 'Zulfiqar Ali Magsi', surname: 'Magsi',
    cnic: '4130720002076', rollNumber: '2K25/EN/207', email: 'fiza.magsi@usindh.edu.pk',
    phone: '03042002076', guardianPhone: '03043002076', guardianName: 'Zulfiqar Ali Magsi', guardianCnic: '41307-2200207-5', guardianProfession: 'Farmer',
    district: 'Dadu', gender: 'Female', department: 'English', program: 'BS English', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.10, cpn: 71.00, admissionCategory: 'Evening', dateOfBirth: '2006-08-15', address: 'Phulji Station, Dadu',
    preferredHostels: ['Undergraduate (U.G) Girls Hostel', 'Marvi Girls Hostel'],
  },
  {
    key: 'app-8', firstName: 'Sadia', lastName: 'Channa', fatherName: 'Shoukat Ali Channa', surname: 'Channa',
    cnic: '4130820002088', rollNumber: '2K25/BBA/208', email: 'sadia.channa@usindh.edu.pk',
    phone: '03042002088', guardianPhone: '03043002088', guardianName: 'Shoukat Ali Channa', guardianCnic: '41308-2200208-7', guardianProfession: 'Merchant',
    district: 'Dadu', gender: 'Female', department: 'Business Administration', program: 'BBA (Hons)', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 2.85, cpn: 58.60, admissionCategory: 'Merit', dateOfBirth: '2006-09-29', address: 'Radhan, Dadu',
    preferredHostels: ['Marvi Girls Hostel'],
  },

  // Badin (6: 3M, 3F)
  {
    key: 'app-9', firstName: 'Asad', lastName: 'Nizamani', fatherName: 'Mirza Khan Nizamani', surname: 'Nizamani',
    cnic: '4130920002091', rollNumber: '2K25/CS/209', email: 'asad.nizamani@usindh.edu.pk',
    phone: '03032002091', guardianPhone: '03033002091', guardianName: 'Mirza Khan Nizamani', guardianCnic: '41309-2200209-1', guardianProfession: 'Landlord',
    district: 'Badin', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.70, cpn: 88.10, admissionCategory: 'Merit', dateOfBirth: '2006-02-27', address: 'Matli Road, Badin',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-10', firstName: 'Naveed', lastName: 'Mandhro', fatherName: 'Haji Ismail Mandhro', surname: 'Mandhro',
    cnic: '4130120002103', rollNumber: '2K25/SE/210', email: 'naveed.mandhro@usindh.edu.pk',
    phone: '03032002103', guardianPhone: '03033002103', guardianName: 'Haji Ismail Mandhro', guardianCnic: '41301-2200210-3', guardianProfession: 'Trader',
    district: 'Badin', gender: 'Male', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.35, cpn: 78.25, admissionCategory: 'Merit', dateOfBirth: '2006-06-11', address: 'Golarchi, Badin',
    preferredHostels: ['Allama Iqbal Hostel', 'Blocks Hostel'],
  },
  {
    key: 'app-11', firstName: 'Danish', lastName: 'Samoon', fatherName: 'Bashir Ahmed Samoon', surname: 'Samoon',
    cnic: '4130220002115', rollNumber: '2K25/BBA/211', email: 'danish.samoon@usindh.edu.pk',
    phone: '03032002115', guardianPhone: '03033002115', guardianName: 'Bashir Ahmed Samoon', guardianCnic: '41302-2200211-5', guardianProfession: 'Clerk',
    district: 'Badin', gender: 'Male', department: 'Business Administration', program: 'BBA (Hons)', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 2.75, cpn: 56.80, admissionCategory: 'SelfFinance', dateOfBirth: '2006-10-05', address: 'Tando Bago, Badin',
    preferredHostels: ['Lal Shahbaz Hostel', 'Allama Iqbal Hostel'],
  },
  {
    key: 'app-12', firstName: 'Komal', lastName: 'Bhatti', fatherName: 'Akram Ali Bhatti', surname: 'Bhatti',
    cnic: '4130320002122', rollNumber: '2K25/CS/212', email: 'komal.bhatti@usindh.edu.pk',
    phone: '03042002122', guardianPhone: '03043002122', guardianName: 'Akram Ali Bhatti', guardianCnic: '41303-2200212-1', guardianProfession: 'Teacher',
    district: 'Badin', gender: 'Female', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.65, cpn: 86.75, admissionCategory: 'Merit', dateOfBirth: '2006-03-01', address: 'Quaid-e-Azam Road, Badin',
    preferredHostels: ['Marvi Girls Hostel', 'Undergraduate (U.G) Girls Hostel'],
  },
  {
    key: 'app-13', firstName: 'Sidra', lastName: 'Khatti', fatherName: 'Raza Muhammad Khatti', surname: 'Khatti',
    cnic: '4130420002134', rollNumber: '2K25/IT/213', email: 'sidra.khatti@usindh.edu.pk',
    phone: '03042002134', guardianPhone: '03043002134', guardianName: 'Raza Muhammad Khatti', guardianCnic: '41304-2200213-3', guardianProfession: 'Businessman',
    district: 'Badin', gender: 'Female', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.20, cpn: 74.10, admissionCategory: 'Merit', dateOfBirth: '2006-07-23', address: 'Talhar, Badin',
    preferredHostels: ['Undergraduate (U.G) Girls Hostel', 'Marvi Girls Hostel'],
  },
  {
    key: 'app-14', firstName: 'Zoya', lastName: 'Khaskheli', fatherName: 'Aijaz Ali Khaskheli', surname: 'Khaskheli',
    cnic: '4130520002146', rollNumber: '2K25/EN/214', email: 'zoya.khaskheli@usindh.edu.pk',
    phone: '03042002146', guardianPhone: '03043002146', guardianName: 'Aijaz Ali Khaskheli', guardianCnic: '41305-2200214-5', guardianProfession: 'Govt Servant',
    district: 'Badin', gender: 'Female', department: 'English', program: 'BS English', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.05, cpn: 69.50, admissionCategory: 'Merit', dateOfBirth: '2006-11-19', address: 'Khoski, Badin',
    preferredHostels: ['Marvi Girls Hostel'],
  },

  // Thatta (5: 3M, 2F)
  {
    key: 'app-15', firstName: 'Faisal', lastName: 'Jokhio', fatherName: 'Yousuf Jokhio', surname: 'Jokhio',
    cnic: '4130620002157', rollNumber: '2K25/CS/215', email: 'faisal.jokhio@usindh.edu.pk',
    phone: '03032002157', guardianPhone: '03033002157', guardianName: 'Yousuf Jokhio', guardianCnic: '41306-2200215-7', guardianProfession: 'Engineer',
    district: 'Thatta', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.85, cpn: 93.10, admissionCategory: 'Merit', dateOfBirth: '2006-01-08', address: 'Makli Colony, Thatta',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-16', firstName: 'Taimoor', lastName: 'Palijo', fatherName: 'Saleem Palijo', surname: 'Palijo',
    cnic: '4130720002169', rollNumber: '2K25/IT/216', email: 'taimoor.palijo@usindh.edu.pk',
    phone: '03032002169', guardianPhone: '03033002169', guardianName: 'Saleem Palijo', guardianCnic: '41307-2200216-9', guardianProfession: 'Advocate',
    district: 'Thatta', gender: 'Male', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.15, cpn: 71.00, admissionCategory: 'Merit', dateOfBirth: '2006-04-28', address: 'Jungshahi, Thatta',
    preferredHostels: ['Allama Iqbal Hostel', 'Sindh University Teachers Hostel'],
  },
  {
    key: 'app-17', firstName: 'Rizwan', lastName: 'Gandro', fatherName: 'Moula Bux Gandro', surname: 'Gandro',
    cnic: '4130820002171', rollNumber: '2K25/EC/217', email: 'rizwan.gandro@usindh.edu.pk',
    phone: '03032002171', guardianPhone: '03033002171', guardianName: 'Moula Bux Gandro', guardianCnic: '41308-2200217-1', guardianProfession: 'Farmer',
    district: 'Thatta', gender: 'Male', department: 'Economics', program: 'BS Economics', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 2.90, cpn: 61.20, admissionCategory: 'Evening', dateOfBirth: '2006-08-03', address: 'Gharo, Thatta',
    preferredHostels: ['Lal Shahbaz Hostel'],
  },
  {
    key: 'app-18', firstName: 'Mehwish', lastName: 'Shirazi', fatherName: 'Syed Anwar Shah Shirazi', surname: 'Shirazi',
    cnic: '4130920002182', rollNumber: '2K25/SE/218', email: 'mehwish.shirazi@usindh.edu.pk',
    phone: '03042002182', guardianPhone: '03043002182', guardianName: 'Syed Anwar Shah Shirazi', guardianCnic: '41309-2200218-1', guardianProfession: 'Lecturer',
    district: 'Thatta', gender: 'Female', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.78, cpn: 90.40, admissionCategory: 'Merit', dateOfBirth: '2006-02-14', address: 'Shahi Bazaar, Thatta',
    preferredHostels: ['Marvi Girls Hostel', 'Undergraduate (U.G) Girls Hostel'],
  },
  {
    key: 'app-19', firstName: 'Laiba', lastName: 'Memon', fatherName: 'Javed Memon', surname: 'Memon',
    cnic: '4130120002194', rollNumber: '2K25/BBA/219', email: 'laiba.memon@usindh.edu.pk',
    phone: '03042002194', guardianPhone: '03043002194', guardianName: 'Javed Memon', guardianCnic: '41301-2200219-3', guardianProfession: 'Businessman',
    district: 'Thatta', gender: 'Female', department: 'Business Administration', program: 'BBA (Hons)', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.28, cpn: 75.80, admissionCategory: 'Merit', dateOfBirth: '2006-05-26', address: 'Mirpur Sakro, Thatta',
    preferredHostels: ['Undergraduate (U.G) Girls Hostel', 'Marvi Girls Hostel'],
  },

  // Mirpurkhas (4: 2M, 2F)
  {
    key: 'app-20', firstName: 'Ahsan', lastName: 'Rajar', fatherName: 'Nabi Bux Rajar', surname: 'Rajar',
    cnic: '4130220002203', rollNumber: '2K25/CS/220', email: 'ahsan.rajar@usindh.edu.pk',
    phone: '03032002203', guardianPhone: '03033002203', guardianName: 'Nabi Bux Rajar', guardianCnic: '41302-2200220-3', guardianProfession: 'Doctor',
    district: 'Mirpurkhas', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.60, cpn: 85.90, admissionCategory: 'Merit', dateOfBirth: '2006-03-10', address: 'Hirabad, Mirpurkhas',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-21', firstName: 'Rehan', lastName: 'Mari', fatherName: 'Dildar Ali Mari', surname: 'Mari',
    cnic: '4130320002215', rollNumber: '2K25/IT/221', email: 'rehan.mari@usindh.edu.pk',
    phone: '03032002215', guardianPhone: '03033002215', guardianName: 'Dildar Ali Mari', guardianCnic: '41303-2200221-5', guardianProfession: 'Farmer',
    district: 'Mirpurkhas', gender: 'Male', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.00, cpn: 67.30, admissionCategory: 'Merit', dateOfBirth: '2006-09-07', address: 'Digri, Mirpurkhas',
    preferredHostels: ['Lal Shahbaz Hostel', 'Allama Iqbal Hostel'],
  },
  {
    key: 'app-22', firstName: 'Nimra', lastName: 'Kaimkhani', fatherName: 'Saleemullah Kaimkhani', surname: 'Kaimkhani',
    cnic: '4130420002226', rollNumber: '2K25/SE/222', email: 'nimra.kaimkhani@usindh.edu.pk',
    phone: '03042002226', guardianPhone: '03043002226', guardianName: 'Saleemullah Kaimkhani', guardianCnic: '41304-2200222-5', guardianProfession: 'Engineer',
    district: 'Mirpurkhas', gender: 'Female', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.82, cpn: 92.00, admissionCategory: 'Merit', dateOfBirth: '2006-01-30', address: 'Gharibabad, Mirpurkhas',
    preferredHostels: ['Marvi Girls Hostel', 'Undergraduate (U.G) Girls Hostel'],
  },
  {
    key: 'app-23', firstName: 'Hira', lastName: 'Arain', fatherName: 'Muhammad Arif Arain', surname: 'Arain',
    cnic: '4130520002238', rollNumber: '2K25/EN/223', email: 'hira.arain@usindh.edu.pk',
    phone: '03042002238', guardianPhone: '03043002238', guardianName: 'Muhammad Arif Arain', guardianCnic: '41305-2200223-7', guardianProfession: 'Trader',
    district: 'Mirpurkhas', gender: 'Female', department: 'English', program: 'BS English', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.12, cpn: 72.40, admissionCategory: 'SelfFinance', dateOfBirth: '2006-06-21', address: 'Kot Ghulam Muhammad, Mirpurkhas',
    preferredHostels: ['Undergraduate (U.G) Girls Hostel', 'Marvi Girls Hostel'],
  },

  // Larkana (3: 1M, 2F)
  {
    key: 'app-24', firstName: 'Shahzaib', lastName: 'Abro', fatherName: 'Nisar Ahmed Abro', surname: 'Abro',
    cnic: '4130620002247', rollNumber: '2K25/CS/224', email: 'shahzaib.abro@usindh.edu.pk',
    phone: '03032002247', guardianPhone: '03033002247', guardianName: 'Nisar Ahmed Abro', guardianCnic: '41306-2200224-7', guardianProfession: 'Banker',
    district: 'Larkana', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.44, cpn: 81.90, admissionCategory: 'Merit', dateOfBirth: '2006-04-12', address: 'Empire Road, Larkana',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-25', firstName: 'Rabia', lastName: 'Junejo', fatherName: 'Altaf Hussain Junejo', surname: 'Junejo',
    cnic: '4130720002252', rollNumber: '2K25/IT/225', email: 'rabia.junejo@usindh.edu.pk',
    phone: '03042002252', guardianPhone: '03043002252', guardianName: 'Altaf Hussain Junejo', guardianCnic: '41307-2200225-1', guardianProfession: 'Teacher',
    district: 'Larkana', gender: 'Female', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.52, cpn: 83.40, admissionCategory: 'Merit', dateOfBirth: '2006-07-04', address: 'Sachul Colony, Larkana',
    preferredHostels: ['Marvi Girls Hostel', 'Undergraduate (U.G) Girls Hostel'],
  },
  {
    key: 'app-26', firstName: 'Bushra', lastName: 'Tunio', fatherName: 'Shabir Ahmed Tunio', surname: 'Tunio',
    cnic: '4130820002264', rollNumber: '2K25/BBA/226', email: 'bushra.tunio@usindh.edu.pk',
    phone: '03042002264', guardianPhone: '03043002264', guardianName: 'Shabir Ahmed Tunio', guardianCnic: '41308-2200226-3', guardianProfession: 'Clerk',
    district: 'Larkana', gender: 'Female', department: 'Business Administration', program: 'BBA (Hons)', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 2.92, cpn: 64.10, admissionCategory: 'Merit', dateOfBirth: '2006-10-18', address: 'Dokri, Larkana',
    preferredHostels: ['Undergraduate (U.G) Girls Hostel'],
  },

  // Sukkur (2: 1M, 1F)
  {
    key: 'app-27', firstName: 'Hassan', lastName: 'Mahar', fatherName: 'Sardar Khan Mahar', surname: 'Mahar',
    cnic: '4130920002279', rollNumber: '2K25/SE/227', email: 'hassan.mahar@usindh.edu.pk',
    phone: '03032002279', guardianPhone: '03033002279', guardianName: 'Sardar Khan Mahar', guardianCnic: '41309-2200227-9', guardianProfession: 'Govt Servant',
    district: 'Sukkur', gender: 'Male', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.38, cpn: 79.60, admissionCategory: 'Merit', dateOfBirth: '2006-05-03', address: 'Military Road, Sukkur',
    preferredHostels: ['Allama Iqbal Hostel', 'Lal Shahbaz Hostel'],
  },
  {
    key: 'app-28', firstName: 'Anum', lastName: 'Mangi', fatherName: 'Khalique Zaman Mangi', surname: 'Mangi',
    cnic: '4130120002286', rollNumber: '2K25/CS/228', email: 'anum.mangi@usindh.edu.pk',
    phone: '03042002286', guardianPhone: '03043002286', guardianName: 'Khalique Zaman Mangi', guardianCnic: '41301-2200228-5', guardianProfession: 'Doctor',
    district: 'Sukkur', gender: 'Female', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.64, cpn: 86.20, admissionCategory: 'Merit', dateOfBirth: '2006-03-27', address: 'Shikarpur Road, Sukkur',
    preferredHostels: ['Marvi Girls Hostel', 'Undergraduate (U.G) Girls Hostel'],
  },
];

// Group 3: 3 Blocked-District Login Students (Jamshoro / Tando Allahyar / Tando Muhammad Khan — globally blocked)
export const DEMO_BLOCKED_STUDENTS: DemoBlockedSeed[] = [
  {
    key: 'blk-1',
    firstName: 'Zeeshan',
    lastName: 'Shoukat',
    fatherName: 'Shoukat Ali',
    surname: 'Shoukat',
    cnic: '4130230003011',
    rollNumber: '2K25/CS/301',
    email: 'zeeshan.jamshoro@usindh.edu.pk',
    phone: '03053003011',
    guardianPhone: '03054003011',
    guardianName: 'Shoukat Ali',
    guardianCnic: '41302-3300301-1',
    guardianProfession: 'Businessman',
    district: 'Jamshoro',
    gender: 'Male',
    department: 'Computer Science',
    program: 'BS Computer Science',
    degreeType: 'BS',
    academicYear: 1,
    semester: 1,
    cgpa: 3.40,
    cpn: 80.5,
    admissionCategory: 'Merit',
    dateOfBirth: '2006-02-02',
    address: 'Phase 1, Jamshoro',
    profileComplete: true,
    expectedResult: 'Profile complete; Application tab shows red district block banner; submit returns 403 NOT_ELIGIBLE.',
  },
  {
    key: 'blk-2',
    firstName: 'Saba',
    lastName: 'Noor',
    fatherName: 'Noor Muhammad',
    surname: 'Noor',
    cnic: '4130330003022',
    rollNumber: '2K25/IT/302',
    email: 'saba.tay@usindh.edu.pk',
    phone: '03053003022',
    guardianPhone: '03054003022',
    guardianName: 'Noor Muhammad',
    guardianCnic: '41303-3300302-1',
    guardianProfession: 'Teacher',
    district: 'Tando Allahyar',
    gender: 'Female',
    department: 'Information Technology',
    program: 'BS Information Technology',
    degreeType: 'BS',
    academicYear: 1,
    semester: 1,
    cgpa: 3.52,
    cpn: 83.0,
    admissionCategory: 'Merit',
    dateOfBirth: '2006-06-14',
    address: 'Main Road, Tando Allahyar',
    profileComplete: true,
    expectedResult: 'Profile complete; Application tab shows red district block banner; submit returns 403 NOT_ELIGIBLE.',
  },
  {
    key: 'blk-3',
    firstName: 'Adeel',
    lastName: 'Mirza',
    fatherName: 'Mirza Aslam',
    surname: 'Mirza',
    cnic: '4130430003033',
    rollNumber: '2K25/BBA/303',
    email: 'adeel.tmk@usindh.edu.pk',
    phone: '03053003033',
    guardianPhone: '03054003033',
    guardianName: 'Mirza Aslam',
    guardianCnic: '41304-3300303-3',
    guardianProfession: 'Clerk',
    district: 'Tando Muhammad Khan',
    gender: 'Male',
    department: 'Business Administration',
    program: 'BBA (Hons)',
    degreeType: 'BS',
    academicYear: 1,
    semester: 1,
    cgpa: 3.10,
    cpn: 72.0,
    admissionCategory: 'Merit',
    dateOfBirth: '2006-09-20',
    address: 'Phuleli Canal Road, Tando Muhammad Khan',
    profileComplete: false,
    expectedResult: 'Incomplete profile (no SUH-1 form yet); Hostel Application tab locked until profile is completed, then blocked by district rule.',
  },
];

// Group 4: 12 Not-Yet-Registered University Records for manual registration testing
export const DEMO_UNREGISTERED_RECORDS: DemoUnregisteredSeed[] = [
  // 6 normal (3M, 3F, allowed districts, Merit, Fresh, CPN 60-90)
  {
    key: 'reg-1', firstName: 'Hamza', lastName: 'Khuwaja', fatherName: 'Irfan Khuwaja', surname: 'Khuwaja',
    cnic: '4130140004011', rollNumber: '2K25/CS/401', email: 'hamza.khuwaja@usindh.edu.pk',
    phone: '03064004011', guardianPhone: '03065004011', guardianName: 'Irfan Khuwaja', guardianCnic: '41301-4400401-1', guardianProfession: 'Trader',
    district: 'Dadu', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.40, cpn: 81.50, admissionCategory: 'Merit', dateOfBirth: '2006-01-12', address: 'Dadu City',
    scenario: 'Normal Fresh Male (Allowed district: Dadu, Merit)',
  },
  {
    key: 'reg-2', firstName: 'Omer', lastName: 'Khaskheli', fatherName: 'Bux Ali Khaskheli', surname: 'Khaskheli',
    cnic: '4130240004023', rollNumber: '2K25/IT/402', email: 'omer.khaskheli@usindh.edu.pk',
    phone: '03064004023', guardianPhone: '03065004023', guardianName: 'Bux Ali Khaskheli', guardianCnic: '41302-4400402-3', guardianProfession: 'Farmer',
    district: 'Badin', gender: 'Male', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.05, cpn: 68.40, admissionCategory: 'Merit', dateOfBirth: '2006-04-05', address: 'Badin City',
    scenario: 'Normal Fresh Male (Allowed district: Badin, Merit)',
  },
  {
    key: 'reg-3', firstName: 'Kashif', lastName: 'Soomro', fatherName: 'Nazeer Soomro', surname: 'Soomro',
    cnic: '4130340004035', rollNumber: '2K25/SE/403', email: 'kashif.soomro@usindh.edu.pk',
    phone: '03064004035', guardianPhone: '03065004035', guardianName: 'Nazeer Soomro', guardianCnic: '41303-4400403-5', guardianProfession: 'Teacher',
    district: 'Thatta', gender: 'Male', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.55, cpn: 85.20, admissionCategory: 'Merit', dateOfBirth: '2006-07-19', address: 'Thatta City',
    scenario: 'Normal Fresh Male (Allowed district: Thatta, Merit)',
  },
  {
    key: 'reg-4', firstName: 'Sanaullah', lastName: 'Mirani', fatherName: 'Qadir Bux Mirani', surname: 'Mirani',
    cnic: '4130440004042', rollNumber: '2K25/CS/404', email: 'mariam.mirani@usindh.edu.pk',
    phone: '03074004042', guardianPhone: '03075004042', guardianName: 'Qadir Bux Mirani', guardianCnic: '41304-4400404-1', guardianProfession: 'Govt Servant',
    district: 'Larkana', gender: 'Female', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.60, cpn: 86.00, admissionCategory: 'Merit', dateOfBirth: '2006-03-14', address: 'Larkana City',
    scenario: 'Normal Fresh Female (Allowed district: Larkana, Merit)',
  },
  {
    key: 'reg-5', firstName: 'Ayesha', lastName: 'Mallah', fatherName: 'Rafique Mallah', surname: 'Mallah',
    cnic: '4130540004054', rollNumber: '2K25/EN/405', email: 'ayesha.mallah@usindh.edu.pk',
    phone: '03074004054', guardianPhone: '03075004054', guardianName: 'Rafique Mallah', guardianCnic: '41305-4400405-3', guardianProfession: 'Lecturer',
    district: 'Sukkur', gender: 'Female', department: 'English', program: 'BS English', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.15, cpn: 72.80, admissionCategory: 'Merit', dateOfBirth: '2006-08-22', address: 'Sukkur City',
    scenario: 'Normal Fresh Female (Allowed district: Sukkur, Merit)',
  },
  {
    key: 'reg-6', firstName: 'Kiran', lastName: 'Talpur', fatherName: 'Ghaffar Talpur', surname: 'Talpur',
    cnic: '4130640004066', rollNumber: '2K25/BBA/406', email: 'kiran.talpur@usindh.edu.pk',
    phone: '03074004066', guardianPhone: '03075004066', guardianName: 'Ghaffar Talpur', guardianCnic: '41306-4400406-5', guardianProfession: 'Banker',
    district: 'Mirpurkhas', gender: 'Female', department: 'Business Administration', program: 'BBA (Hons)', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 2.95, cpn: 63.50, admissionCategory: 'Merit', dateOfBirth: '2006-11-09', address: 'Mirpurkhas City',
    scenario: 'Normal Fresh Female (Allowed district: Mirpurkhas, Merit)',
  },
  // 1 Re-Allotment (semester 3+, Student ID Card path)
  {
    key: 'reg-7', firstName: 'Zain', lastName: 'Bhutto', fatherName: 'Aslam Bhutto', surname: 'Bhutto',
    cnic: '4130740004077', rollNumber: '2K23/CS/407', email: 'zain.bhutto@usindh.edu.pk',
    phone: '03064004077', guardianPhone: '03065004077', guardianName: 'Aslam Bhutto', guardianCnic: '41307-4400407-7', guardianProfession: 'Engineer',
    district: 'Dadu', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 3, semester: 5, cgpa: 3.50, cpn: 84.00, admissionCategory: 'Merit', dateOfBirth: '2003-05-16', address: 'Dadu City',
    scenario: 'Re-Allotment path (Semester 5 -> requires Student ID Card instead of Admission Challan)',
  },
  // 1 Self Finance
  {
    key: 'reg-8', firstName: 'Bilawal', lastName: 'Memon', fatherName: 'Rashid Memon', surname: 'Memon',
    cnic: '4130840004089', rollNumber: '2K25/SE/408', email: 'bilawal.memon@usindh.edu.pk',
    phone: '03064004089', guardianPhone: '03065004089', guardianName: 'Rashid Memon', guardianCnic: '41308-4400408-9', guardianProfession: 'Businessman',
    district: 'Badin', gender: 'Male', department: 'Software Engineering', program: 'BS Software Engineering', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.25, cpn: 76.00, admissionCategory: 'SelfFinance', dateOfBirth: '2006-06-30', address: 'Badin City',
    scenario: 'Self Finance category test (Admission Category = SelfFinance)',
  },
  // 1 Evening
  {
    key: 'reg-9', firstName: 'Malaika', lastName: 'Qureshi', fatherName: 'Sajid Qureshi', surname: 'Qureshi',
    cnic: '4130940004098', rollNumber: '2K25/IT/409', email: 'malaika.qureshi@usindh.edu.pk',
    phone: '03074004098', guardianPhone: '03075004098', guardianName: 'Sajid Qureshi', guardianCnic: '41309-4400409-7', guardianProfession: 'Advocate',
    district: 'Thatta', gender: 'Female', department: 'Information Technology', program: 'BS Information Technology', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.30, cpn: 77.50, admissionCategory: 'Evening', dateOfBirth: '2006-09-12', address: 'Thatta City',
    scenario: 'Evening category test (Admission Category = Evening)',
  },
  // 2 Blocked-District
  {
    key: 'reg-10', firstName: 'Suhail', lastName: 'Rind', fatherName: 'Nawab Rind', surname: 'Rind',
    cnic: '4130140004101', rollNumber: '2K25/CS/410', email: 'suhail.rind@usindh.edu.pk',
    phone: '03064004101', guardianPhone: '03065004101', guardianName: 'Nawab Rind', guardianCnic: '41301-4400410-1', guardianProfession: 'Farmer',
    district: 'Jamshoro', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.45, cpn: 82.00, admissionCategory: 'Merit', dateOfBirth: '2006-02-25', address: 'Jamshoro City',
    scenario: 'Blocked district registration test (District = Jamshoro)',
  },
  {
    key: 'reg-11', firstName: 'Noor', lastName: 'Fatima', fatherName: 'Javed Ali', surname: 'Ali',
    cnic: '4130240004112', rollNumber: '2K25/BBA/411', email: 'noor.tay@usindh.edu.pk',
    phone: '03074004112', guardianPhone: '03075004112', guardianName: 'Javed Ali', guardianCnic: '41302-4400411-1', guardianProfession: 'Merchant',
    district: 'Tando Allahyar', gender: 'Female', department: 'Business Administration', program: 'BBA (Hons)', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.50, cpn: 83.20, admissionCategory: 'Merit', dateOfBirth: '2006-07-08', address: 'Tando Allahyar',
    scenario: 'Blocked district registration test (District = Tando Allahyar)',
  },
  // 1 High-CPN (>= 92) ranking test
  {
    key: 'reg-12', firstName: 'Arsalan', lastName: 'Shaikh', fatherName: 'Tariq Shaikh', surname: 'Shaikh',
    cnic: '4130340004123', rollNumber: '2K25/CS/412', email: 'arsalan.shaikh@usindh.edu.pk',
    phone: '03064004123', guardianPhone: '03065004123', guardianName: 'Tariq Shaikh', guardianCnic: '41303-4400412-3', guardianProfession: 'Doctor',
    district: 'Dadu', gender: 'Male', department: 'Computer Science', program: 'BS Computer Science', degreeType: 'BS',
    academicYear: 1, semester: 1, cgpa: 3.92, cpn: 94.60, admissionCategory: 'Merit', dateOfBirth: '2006-01-03', address: 'Dadu City',
    scenario: 'High-CPN ranking test (CPN = 94.60, Allowed district: Dadu)',
  },
];

export const EXTRA_APPLICANTS = 38;
export const FRESH_SEATS_PER_GENDER = 8;

const EXTRA_RAW: Array<{
  fn: string;
  ln: string;
  father: string;
  gender: 'Male' | 'Female';
  district: string;
  dept: string;
  prog: string;
  cpn: number;
  cgpa: number;
  cat: 'Merit' | 'SelfFinance' | 'Evening';
}> = [
  { fn: 'Saad', ln: 'Laghari', father: 'Haji Khan Laghari', gender: 'Male', district: 'Tharparkar', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 97.00, cgpa: 3.95, cat: 'Merit' },
  { fn: 'Hira', ln: 'Bajeer', father: 'Ramesh Bajeer', gender: 'Female', district: 'Tharparkar', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 92.50, cgpa: 3.88, cat: 'Merit' },
  { fn: 'Waqas', ln: 'Nohri', father: 'Sadiq Ali Nohri', gender: 'Male', district: 'Tharparkar', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 92.50, cgpa: 3.85, cat: 'Merit' },
  { fn: 'Sana', ln: 'Meghwar', father: 'Kishore Kumar', gender: 'Female', district: 'Tharparkar', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 89.20, cgpa: 3.74, cat: 'Merit' },
  { fn: 'Yasir', ln: 'Arisar', father: 'Muhammad Hassan', gender: 'Male', district: 'Tharparkar', dept: 'Business Administration', prog: 'BBA (Hons)', cpn: 86.40, cgpa: 3.62, cat: 'Merit' },
  { fn: 'Amina', ln: 'Junejo', father: 'Asghar Ali Junejo', gender: 'Female', district: 'Tharparkar', dept: 'English', prog: 'BS English', cpn: 86.40, cgpa: 3.60, cat: 'SelfFinance' },
  { fn: 'Faisal', ln: 'Rahimoon', father: 'Nizamuddin Rahimoon', gender: 'Male', district: 'Tharparkar', dept: 'Economics', prog: 'BS Economics', cpn: 78.00, cgpa: 3.30, cat: 'Merit' },

  { fn: 'Nadia', ln: 'Panhwar', father: 'Manzoor Ali Panhwar', gender: 'Female', district: 'Dadu', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 94.10, cgpa: 3.90, cat: 'Merit' },
  { fn: 'Hamid', ln: 'Jamali', father: 'Ghulam Sarwar Jamali', gender: 'Male', district: 'Dadu', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 88.00, cgpa: 3.70, cat: 'Merit' },
  { fn: 'Mahnoor', ln: 'Solangi', father: 'Pervez Ali Solangi', gender: 'Female', district: 'Dadu', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 83.50, cgpa: 3.51, cat: 'Merit' },
  { fn: 'Zubair', ln: 'Babr', father: 'Shoukat Ali Babr', gender: 'Male', district: 'Dadu', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 78.00, cgpa: 3.32, cat: 'Evening' },
  { fn: 'Rabia', ln: 'Channa', father: 'Wazir Ali Channa', gender: 'Female', district: 'Dadu', dept: 'English', prog: 'BS English', cpn: 71.40, cgpa: 3.05, cat: 'Merit' },
  { fn: 'Adnan', ln: 'Rind', father: 'Bakhshal Khan Rind', gender: 'Male', district: 'Dadu', dept: 'Business Administration', prog: 'BBA (Hons)', cpn: 64.50, cgpa: 2.85, cat: 'Merit' },

  { fn: 'Sadia', ln: 'Wassan', father: 'Imdad Ali Wassan', gender: 'Female', district: 'Sanghar', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 90.80, cgpa: 3.80, cat: 'Merit' },
  { fn: 'Junaid', ln: 'Mari', father: 'Sher Muhammad Mari', gender: 'Male', district: 'Sanghar', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 84.70, cgpa: 3.55, cat: 'Merit' },
  { fn: 'Nimra', ln: 'Hingoro', father: 'Altaf Hussain Hingoro', gender: 'Female', district: 'Sanghar', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 76.20, cgpa: 3.24, cat: 'SelfFinance' },
  { fn: 'Shahzaib', ln: 'Nizamani', father: 'Raza Nizamani', gender: 'Male', district: 'Sanghar', dept: 'Economics', prog: 'BS Economics', cpn: 69.00, cgpa: 2.98, cat: 'Merit' },
  { fn: 'Kainat', ln: 'Magsi', father: 'Zulfiqar Ali Magsi', gender: 'Female', district: 'Sanghar', dept: 'Business Administration', prog: 'BBA (Hons)', cpn: 58.30, cgpa: 2.65, cat: 'Merit' },

  { fn: 'Umair', ln: 'Phulpoto', father: 'Nisar Ahmed Phulpoto', gender: 'Male', district: 'Khairpur', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 91.50, cgpa: 3.82, cat: 'Merit' },
  { fn: 'Zainab', ln: 'Kubhar', father: 'Mumtaz Ali Kubhar', gender: 'Female', district: 'Khairpur', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 85.20, cgpa: 3.58, cat: 'Merit' },
  { fn: 'Awais', ln: ' Maitlo', father: 'Khuda Bux Maitlo', gender: 'Male', district: 'Khairpur', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 74.60, cgpa: 3.18, cat: 'Merit' },
  { fn: 'Areeba', ln: 'Ujan', father: 'Shakeel Ahmed Ujan', gender: 'Female', district: 'Khairpur', dept: 'English', prog: 'BS English', cpn: 64.50, cgpa: 2.84, cat: 'Merit' },
  { fn: 'Noman', ln: 'Siyal', father: 'Muhammad Arif Siyal', gender: 'Male', district: 'Khairpur', dept: 'Economics', prog: 'BS Economics', cpn: 53.40, cgpa: 2.48, cat: 'Evening' },

  { fn: 'Sobia', ln: 'Mandhro', father: 'Abdul Majeed Mandhro', gender: 'Female', district: 'Badin', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 87.30, cgpa: 3.66, cat: 'Merit' },
  { fn: 'Tahir', ln: 'Halepoto', father: 'Ibrahim Halepoto', gender: 'Male', district: 'Badin', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 80.10, cgpa: 3.40, cat: 'Merit' },
  { fn: 'Iqra', ln: 'Narejo', father: 'Saleh Muhammad Narejo', gender: 'Female', district: 'Badin', dept: 'Business Administration', prog: 'BBA (Hons)', cpn: 67.80, cgpa: 2.94, cat: 'Merit' },
  { fn: 'Kashif', ln: 'Bhurgri', father: 'Ameenullah Bhurgri', gender: 'Male', district: 'Badin', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 50.00, cgpa: 2.35, cat: 'Merit' },

  { fn: 'Farwa', ln: 'Kumbhar', father: 'Liaquat Ali Kumbhar', gender: 'Female', district: 'Umerkot', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 89.90, cgpa: 3.76, cat: 'Merit' },
  { fn: 'Rameez', ln: 'Dars', father: 'Haji Anwar Dars', gender: 'Male', district: 'Umerkot', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 75.40, cgpa: 3.21, cat: 'SelfFinance' },
  { fn: 'Amna', ln: 'Rajar', father: 'Muhammad Usman Rajar', gender: 'Female', district: 'Umerkot', dept: 'English', prog: 'BS English', cpn: 61.20, cgpa: 2.75, cat: 'Merit' },

  { fn: 'Sameer', ln: 'Abro', father: 'Sikandar Ali Abro', gender: 'Male', district: 'Larkana', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 93.40, cgpa: 3.89, cat: 'Merit' },
  { fn: 'Hafsa', ln: 'Katpar', father: 'Habibullah Katpar', gender: 'Female', district: 'Larkana', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 79.60, cgpa: 3.36, cat: 'Merit' },
  { fn: 'Muzamil', ln: 'tunio', father: 'Ghulam Mustafa Tunio', gender: 'Male', district: 'Larkana', dept: 'Economics', prog: 'BS Economics', cpn: 56.80, cgpa: 2.58, cat: 'Merit' },

  { fn: 'Laiba', ln: 'Mahar', father: 'Abdul Wahab Mahar', gender: 'Female', district: 'Sukkur', dept: 'Software Engineering', prog: 'BS Software Engineering', cpn: 82.90, cgpa: 3.49, cat: 'Merit' },
  { fn: 'Haris', ln: 'Korai', father: 'Javed Iqbal Korai', gender: 'Male', district: 'Sukkur', dept: 'Business Administration', prog: 'BBA (Hons)', cpn: 66.10, cgpa: 2.89, cat: 'Merit' },

  { fn: 'Momal', ln: 'Jakhrani', father: 'Mir Hassan Jakhrani', gender: 'Female', district: 'Jacobabad', dept: 'Computer Science', prog: 'BS Computer Science', cpn: 81.50, cgpa: 3.44, cat: 'Merit' },
  { fn: 'Aftab', ln: 'Domki', father: 'Sardar Ali Domki', gender: 'Male', district: 'Jacobabad', dept: 'Information Technology', prog: 'BS Information Technology', cpn: 60.50, cgpa: 2.71, cat: 'Merit' },

  { fn: 'Mehak', ln: 'Khosso', father: 'Dilawar Khan Khosso', gender: 'Female', district: 'Mirpurkhas', dept: 'English', prog: 'BS English', cpn: 72.00, cgpa: 3.10, cat: 'Merit' },
];

export const DEMO_EXTRA_APPLICANTS: DemoApplicantSeed[] = EXTRA_RAW.map((r, idx) => {
  const num = idx + 1;
  const prefix = `4130${(num % 9) + 1}`;
  const mid = String(5000 + num).padStart(6, '0');
  // Odd last digit = Male, Even last digit = Female
  const lastDigit = r.gender === 'Male' ? ((num * 2 - 1) % 10) : ((num * 2) % 10);
  const cnic = `${prefix}${mid}5${lastDigit}`;
  const deptCode = r.dept === 'Computer Science' ? 'CS' : r.dept === 'Software Engineering' ? 'SE' : r.dept === 'Information Technology' ? 'IT' : r.dept === 'Business Administration' ? 'BBA' : r.dept === 'English' ? 'EN' : 'EC';
  const rollNumber = `2K25/${deptCode}/${500 + num}`;
  const cleanFn = r.fn.trim().toLowerCase().replace(/\s+/g, '');
  const cleanLn = r.ln.trim().toLowerCase().replace(/\s+/g, '');
  const email = `${cleanFn}.${cleanLn}.${500 + num}@usindh.edu.pk`;
  const phoneSuffix = `${String(500 + num).padStart(3, '0')}${String(1000 + num).slice(-4)}`;
  return {
    key: `extra-${num}`,
    firstName: r.fn.trim(),
    lastName: r.ln.trim(),
    fatherName: r.father,
    surname: r.ln.trim(),
    cnic,
    rollNumber,
    email,
    phone: `0305${phoneSuffix}`,
    guardianPhone: `0306${phoneSuffix}`,
    guardianName: r.father,
    guardianCnic: `${prefix}-55${String(50000 + num).slice(-5)}-${r.gender === 'Male' ? 1 : 2}`,
    guardianProfession: num % 3 === 0 ? 'Teacher' : num % 3 === 1 ? 'Farmer' : 'Govt Servant',
    district: r.district,
    gender: r.gender,
    department: r.dept,
    program: r.prog,
    degreeType: 'BS',
    academicYear: 1,
    semester: 1,
    cgpa: r.cgpa,
    cpn: r.cpn,
    admissionCategory: r.cat,
    dateOfBirth: `2006-0${(num % 9) + 1}-${String(10 + (num % 18))}`,
    address: `${r.district} City, Sindh`,
    preferredHostels: [],
  };
});

