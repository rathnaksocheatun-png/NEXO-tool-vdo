import { NextResponse } from "next/server";
export async function GET(){return NextResponse.json({ok:true,app:"NEXO",databaseConfigured:Boolean(process.env.DATABASE_URL),metaConfigured:Boolean(process.env.META_APP_ID&&process.env.META_APP_SECRET&&process.env.META_REDIRECT_URI),publishingEnabled:false,notice:"Publishing remains disabled until Meta OAuth and permissions are verified."});}
