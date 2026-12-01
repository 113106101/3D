import mysql from "mysql2/promise";
import dotenv from "dotenv";
dotenv.config();

export const db = mysql.createPool({
  host: "203.64.84.39",
  user: "root",
  password: "H701_UniversityDatabase",
  database: "test",
});
