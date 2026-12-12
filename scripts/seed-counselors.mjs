import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env.local");
let mongoUri = process.env.MONGODB_URI || "";

if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("MONGODB_URI=")) {
      mongoUri = trimmed.replace("MONGODB_URI=", "").replace(/^["']|["']$/g, "").trim();
      break;
    }
  }
}

if (!mongoUri) {
  console.error("Error: MONGODB_URI environment variable is required.");
  process.exit(1);
}

const BRANCH_COUNSELORS = [
  {
    branchName: "Ahmedabad",
    counselors: ["Vanita Jaswani", "Hitakshi Sangani", "Vaniya Ashok P."],
  },
  {
    branchName: "Bangalore",
    counselors: ["M. Usha Rani", "Chandrika", "Keerthi R P"],
  },
  {
    branchName: "Bhopal",
    counselors: ["Jayraj Suryawanshi", "ALVEENA KHAN", "Vaishali Patil"],
  },
  {
    branchName: "Chennai",
    counselors: ["Jayshree S", "Sunil", "Yukesh"],
  },
  {
    branchName: "Delhi CP",
    counselors: [
      "Manish Kumar",
      "Beena Devi",
      "Danish Aftab",
      "Manish Singh",
      "Mohammad Syed",
      "Mohd. Rizwan",
      "Sapna",
      "Shailendra Kumar Shukla",
    ],
  },
  {
    branchName: "Guwahati",
    counselors: ["Khampha Brahma", "Jahangir Alam", "Shivani Thapa"],
  },
  {
    branchName: "Hyderabad",
    counselors: ["Krishna Kumari", "Vaishnavi Thurimella"],
  },
  {
    branchName: "Indore",
    counselors: ["Divyanshu Patidar", "Aadarsh Yadav", "Ayaz Khan", "Monika Jhala"],
  },
  {
    branchName: "Jaipur",
    counselors: ["Ashwin Dev Poddar", "Ravina Gurjar"],
  },
  {
    branchName: "Kanpur",
    counselors: [
      "Irshad",
      "Abhishek Shukla",
      "Jatan Shrivastav",
      "Kanishka Singh",
      "Nilesh Sahu",
      "Rahat Parveen",
      "Somya Mishra",
    ],
  },
  {
    branchName: "Kolkata",
    counselors: ["Reshma Ali", "Barsha Das", "Firoz Mondal", "Plaban Hazra"],
  },
  {
    branchName: "Kota",
    counselors: ["Naushad Mohammad", "Azra Ali"],
  },
  {
    branchName: "LAU International Team",
    counselors: ["Chandan Singh"],
  },
  {
    branchName: "LAU Team",
    counselors: ["Abhijeet Varma", "Khushboo rana", "Rupal", "shefali"],
  },
  {
    branchName: "Mumbai",
    counselors: [
      "Sana Allarakha",
      "Shashi Viney Kumar",
      "Shefali Dharmesh Sharma",
      "Shubhangi Kharait",
    ],
  },
  {
    branchName: "OSD Team",
    counselors: ["Neha Bishnoi", "Abhishek Sonkar", "Surbhi Gupta Julka"],
  },
  {
    branchName: "Patna",
    counselors: ["Rahul Mishra", "Bhashkar Kumar Mishra", "Chandan Rai"],
  },
  {
    branchName: "Pune",
    counselors: ["Annu Sawaiyan", "Pratiksha Honmale"],
  },
  {
    branchName: "Raipur",
    counselors: ["Nitin Pardhi", "Bhavna Soni", "Kajal Shrivas", "manveerpal"],
  },
  {
    branchName: "RCSC Team",
    counselors: [
      "Renu Sharma",
      "Anchal Batra",
      "Anshul Singh",
      "Anuj Sahu",
      "Krishan Mohan Pandey",
      "KRISHN KUMAR PAL",
      "Pramita Dargan",
      "Priyanka Rathod",
      "Ruchi Nigam",
      "Shikha Alonia",
      "Tarunesh Choudhary",
    ],
  },
  {
    branchName: "Trivandrum",
    counselors: ["Kridarth S Nair", "Aancy", "Geetha"],
  },
  {
    branchName: "Vizag",
    counselors: ["Ms. Pitta Asha Kumari", "Panigrahi Charitha", "Y.Avinash"],
  },
];

async function run() {
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;
  const branchesCol = db.collection("branches");
  const counselorsCol = db.collection("counselors");

  let inserted = 0;
  let existingCount = 0;

  for (const entry of BRANCH_COUNSELORS) {
    const branch = await branchesCol.findOne({
      name: { $regex: new RegExp(`^${entry.branchName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
    });

    if (!branch) {
      console.warn(`Branch not found in DB: ${entry.branchName}`);
      continue;
    }

    for (const rawName of entry.counselors) {
      const name = rawName.trim();
      if (!name) continue;

      const existing = await counselorsCol.findOne({
        branchId: branch._id,
        name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
      });

      if (!existing) {
        await counselorsCol.insertOne({
          name,
          branchId: branch._id,
          status: "active",
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        inserted++;
      } else {
        existingCount++;
      }
    }
  }

  const total = await counselorsCol.countDocuments();
  console.log(`Counselors seeded: ${inserted} inserted, ${existingCount} existing, ${total} total.`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Failed to seed counselors:", err);
  process.exit(1);
});
