import { COMPANY } from './firebase';
// Logo CEME cố định cho mọi biểu mẫu in / Excel (data URL PNG nhúng sẵn, cao 120px)
import { LOGO_BIEU_MAU as LOGO } from '../assets/logoBieuMau';

/** Thông tin công ty in trên biểu mẫu: điền sẵn, không cấu hình trong app */
export type Company = { name: string; logo: string };
const company: Company = { name: COMPANY, logo: LOGO };

export const companyNow = () => company;

/** Tên pháp nhân in trên biên bản */
export const LEGAL_NAME = 'CÔNG TY CỔ PHẦN CƠ ĐIỆN THỦ ĐÔ (CEME)';
