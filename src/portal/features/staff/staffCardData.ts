export type StaffIdentity = {
  profile_id: string;
  number: string;
  scan_id?: string;
  full_name: string;
  email: string;
  job_title: string | null;
  avatar_path: string | null;
  birth_date: string | null;
  hired_on: string | null;
};

