import OpenAI from "openai";
import sql from "../configs/db.js";
import { clerkClient } from "@clerk/express";
import axios from "axios";
import {v2 as cloudinary} from "cloudinary"
import FormData from "form-data";
import fs from "fs";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pdf=require('pdf-parse');



const AI = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"
});

export const generateArticle=async(req,res)=>{
  try{
      const {userId}=req.auth();
      const {prompt,length}=req.body;
      const plan=req.plan;
      const free_usage=req.free_usage;

      if(plan!=='premium'&&free_usage>=10){
            return res.json({success:false,message:'Limit reached upgrade to continue.'})
      }
      const response = await AI.chat.completions.create({
    model: "gemini-3-flash-preview",
    messages: [
         {
            role: "user",
            content: prompt,
        },

    ],
    temperature:0.7,
    max_tokens:86400
});
const content=response.choices[0].message.content;
await sql `INSERT INTO creations (user_id,prompt,content,type)
VALUES (${userId},${prompt},${content},'article')`

if(plan!=='premium'){
      await clerkClient.users.updateUserMetadata(userId,{
            privateMetadata:{
                  free_usage:free_usage+1
            }
      })
}
res.json({success:true,content})
  }
  catch(error){
  console.log(error.message);
  res.json({success:false,message:error.message})
  }
}

export const generateBlogTitle=async(req,res)=>{
  try{
      const {userId}=req.auth();
      const {prompt}=req.body;
      const plan=req.plan;
      const free_usage=req.free_usage;

      if(plan!=='premium'&&free_usage>=10){
            return res.json({success:false,message:'Limit reached upgrade to continue.'})
      }
      const response = await AI.chat.completions.create({
    model: "gemini-3-flash-preview",
    messages: [
         {
            role: "user",
            content: prompt,
        },

    ],
    temperature:0.7,
    max_tokens:10000
});
const content=response.choices[0].message.content;
await sql `INSERT INTO creations (user_id,prompt,content,type)
VALUES (${userId},${prompt},${content},'blog-title')`

if(plan!=='premium'){
      await clerkClient.users.updateUserMetadata(userId,{
            privateMetadata:{
                  free_usage:free_usage+1
            }
      })
}
res.json({success:true,content})
  }
  catch(error){
  console.log(error.message);
  res.json({success:false,message:error.message})
  }
}


export const generateImage = async (req, res) => {
  try {
    const { userId } = req.auth();
    const { prompt, publish } = req.body;

    const plan = "premium";

    if (plan !== "premium") {
      return res.json({
        success: false,
        message: "This feature is only available for premium users.",
      });
    }

    const response = await axios.post(
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/@cf/stabilityai/stable-diffusion-xl-base-1.0`,
      { prompt },
      {
        headers: {
          Authorization: `Bearer ${process.env.CF_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        responseType: "arraybuffer",
      }
    );

    const base64Image = `data:image/png;base64,${Buffer.from(
      response.data
    ).toString("base64")}`;

    const { secure_url } = await cloudinary.uploader.upload(base64Image);

    await sql`
      INSERT INTO creations (user_id,prompt,content,type,publish)
      VALUES (${userId},${prompt},${secure_url},'image',${publish ?? false})
    `;

    res.json({ success: true, secure_url });
  } catch (error) {
    console.log(error.response?.data || error);
    res.json({ success: false, message: error.message });
  }
};

export const removeImageBackground=async(req,res)=>{
  try{
      const {userId}=req.auth();
     const image=req.file
      const plan=req.plan;
      

      if(plan!=='premium'){
            return res.json({success:false,message:'This feature is only available for premium users.'}

            )
      }





const {secure_url}= await cloudinary.uploader.upload(image.path,{
      transformation:[
            {
                  effect:'background_removal',
                  background_removal:'remove_the_background',
            }
      ]
});


await sql `INSERT INTO creations (user_id,prompt,content,type)
VALUES (${userId},'Remove background from image',${secure_url},'image')`

res.json({success:true,content:secure_url})
  }
  catch(error){
  console.log(error.message);
  res.json({success:false,message:error.message})
  }
}


export const removeImageObject=async(req,res)=>{
  try{
      const {userId}=req.auth();
      const {object}=req.body;
     const image=req.file
      const plan='premium';
      

      if(plan!=='premium'){
            return res.json({success:false,message:'This feature is only available for premium users.'}

            )
      }





const {public_id}= await cloudinary.uploader.upload(image.path)

const imageUrl=cloudinary.url(public_id,{
      transformation:[{effect:`gen_remove:${object}`}],
      resource_type:'image'
})


await sql `INSERT INTO creations (user_id,prompt,content,type)
VALUES (${userId},${`Removed ${object} from image`},${imageUrl},'image')`

res.json({success:true,content:imageUrl})
  }
  catch(error){
  console.log(error.message);
  res.json({success:false,message:error.message})
  }
}

export const resumeReview=async(req,res)=>{
  try{
      const {userId}=req.auth();
     const resume=req.file
      const plan=req.plan;
      
if (!resume) {
  return res.json({ success:false, message:"No file uploaded" });
}
      

      if(plan!=='premium'){
            return res.json({success:false,message:'This feature is only available for premium users.'}

            )
      }
  if(resume.size>5*1024*1024){
      return res.json({success:false,message:'Resume file size exceeds allowed size (5MB).'})

  }
const dataBuffer=fs.readFileSync(resume.path);
const pdfData=await pdf(dataBuffer);

const prompt=`Review the following resume and provide constructive feedback on it's strengths,weaknesses,and areas for improvement. Resume Content:\n\n${pdfData.text}`

const response = await AI.chat.completions.create({
    model: "gemini-1.5-flash"
,
    messages: [
         {
            role: "user",
            content: prompt,
        },

    ],
    temperature:0.7,
    max_tokens:1000
});
const content=response.choices[0].message.content;

await sql `INSERT INTO creations (user_id,prompt,content,type)
VALUES (${userId},'Review the uploaded resume',${content},'resume-review')`

res.json({success:true,content})
  }
  catch(error){
  console.log(error.message);
  res.json({success:false,message:error.message})
  }
}