# Local Testing & AWS Deployment Guide

Step-by-step instructions to verify **ExamPulse** on `localhost` and deploy the full serverless stack to AWS.

---

## 1. Prerequisites & CLI Setup (Windows)

1. **Install AWS CLI v2 and AWS SAM CLI** (run in PowerShell):
   ```powershell
   winget install --id Amazon.AWSCLI --exact
   winget install --id Amazon.SAM-CLI --exact
   ```
2. **Reload `PATH`** in your current PowerShell terminal (or restart your editor completely):
   ```powershell
   $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
   ```
3. **Verify installations:**
   ```powershell
   aws --version
   sam --version
   ```
4. **Configure AWS credentials** (using an IAM user's Access Key, not the root user):
   ```powershell
   aws configure
   ```
   - **AWS Access Key ID:** `<your IAM access key (starts with AKIA...)>`
   - **AWS Secret Access Key:** `<your IAM secret key>`
   - **Default region name:** `ap-south-1`
   - **Default output format:** `json`
   - **Configure AWS skills and the AWS MCP server...:** `n`
5. **Verify your AWS connection:**
   ```powershell
   aws sts get-caller-identity
   ```

---

## 2. Check & Test on Localhost (Before AWS Deployment)

1. **Set up Python & run backend tests** (uses `moto` mocked DynamoDB):
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements-dev.txt
   .\.venv\Scripts\python.exe -m pytest -v
   ```
   *(Optional 75-user load benchmark: `.\.venv\Scripts\python.exe tests/load/load_test.py --users 75`)*

2. **Build Tailwind CSS & preview the frontend:**
   ```powershell
   npm install
   npm run css:build
   npm run preview
   ```
   Open **`http://localhost:8080`** in your browser.
   > **Note:** Until the AWS backend is deployed and `frontend/js/config.js` is filled in, the login page will display a banner reminding you to configure AWS.

---

## 3. Deploy the Whole Project to AWS

> **Team Note (Shared Backend):** Only **one** person needs to run Step 3.1 (`sam deploy`) for `exam-system-dev`. Other teammates in the same AWS account should **skip Step 3.1** (otherwise `sam deploy` will fail with `ResourceExistenceCheck`) and simply copy the shared `COGNITO_APP_CLIENT_ID` and `API_BASE_URL` into `frontend/js/config.js`. If a teammate wants their own isolated backend, they must use a unique `--stack-name` and `Environment` (e.g., `dev2`).

1. **Validate, build, and deploy the SAM stack:**
   ```powershell
   sam validate -t infrastructure/template.yaml
   sam build -t infrastructure/template.yaml
   sam deploy --guided --stack-name exam-system-dev
   ```
   During `--guided`:
   - **Stack Name:** `exam-system-dev`
   - **AWS Region:** `ap-south-1`
   - **Environment:** `dev`
   - **SesSenderEmail:** `<your email address for result notifications>`
   - **FrontendOrigin:** `*` (allows testing from `http://localhost:8080` before locking down CORS to your CloudFront URL)

   This automatically provisions:
   - **6 DynamoDB tables** (`ExamSystem-Users-dev`, `Exams`, `Questions`, `Attempts`, `Results`, `AuditLogs`) in `PAY_PER_REQUEST` (On-demand) mode with all GSIs
   - **Amazon Cognito** User Pool, App Client, and `Admin` / `Teacher` / `Student` groups
   - **AWS Lambda** functions & **API Gateway** REST API
   - **Amazon S3** bucket & **CloudFront** distribution

2. **Connect `frontend/js/config.js` using the SAM Outputs:**
   ```javascript
   export const CONFIG = {
     APP_NAME: "ExamPulse",
     AWS_REGION: "ap-south-1",
     COGNITO_APP_CLIENT_ID: "<CognitoAppClientId from SAM outputs>",
     API_BASE_URL: "<ApiBaseUrl from SAM outputs>",
   };
   ```

3. **Test end-to-end on localhost:**
   Run `npm run preview` and open `http://localhost:8080` to test registration, email verification, login, exams, and live DynamoDB persistence.

4. **Verify your sender email in Amazon SES:**
   Open the **Amazon SES** console in `ap-south-1` and verify your `SesSenderEmail` address so result notification emails can be sent.

5. **Deploy the frontend to S3 & CloudFront:**
   Find your CloudFront Distribution ID (matching `CloudFrontDomainName` from the SAM outputs):
   ```powershell
   aws cloudfront list-distributions --query "DistributionList.Items[?DomainName=='<CloudFrontDomainName>'].Id" --output text
   ```
   Then run:
   ```powershell
   .\scripts\deploy_frontend.ps1 -BucketName "<FrontendBucketName>" -DistributionId "<CloudFrontDistributionId>"
   ```
   Your live app will be available at `https://<CloudFrontDomainName>`.

---

## 4. Create Your First Admin Account

1. Register a normal account through the UI and verify its email.
2. In the **AWS DynamoDB Console**, open `ExamSystem-Users-dev`, find your user's `userId`, and update:
   - `role` → `"ADMIN"`
   - `status` → `"ACTIVE"`
3. Optionally add the user to the `Admin` group in the **Amazon Cognito** User Pool.

---

## 5. Work Log (2026-12-11)

- **SAM Template Fixes (`infrastructure/template.yaml`):**
  - Quoted API Gateway `Path` values containing path parameters (`{userId}`, `{examId}`, `{questionId}`, `{attemptId}`, `{resultId}`) inside YAML flow mappings and verified with `sam validate -t infrastructure/template.yaml`.
  - Temporarily commented out CloudFront resources (`FrontendOAC`, `FrontendDistribution`, `FrontendBucketPolicy`, and `CloudFrontDomainName`) due to an AWS account CloudFront verification restriction, keeping DynamoDB, Cognito, Lambda, API Gateway, S3, and CloudWatch active.
- **AWS Stack Deployment:**
  - Built and deployed stack `online-exam-dev` (`Environment=dev`, `Region=ap-south-1`, `FrontendOrigin=*`) using `sam build -t infrastructure/template.yaml` and `sam deploy`.
- **Frontend Environment & Localhost Preview:**
  - Created `frontend/.env` (already ignored by `.gitignore`) to hold `AWS_REGION`, `COGNITO_APP_CLIENT_ID`, and `API_BASE_URL` without committing them to GitHub.
  - Updated `frontend/js/config.js` to load configuration from `frontend/.env` via `fetch` + top-level `await`.
  - Updated `frontend/js/app.js` to call `renderRoute()` immediately when `document.readyState !== "loading"` so the UI renders properly with `npm run preview` on `http://localhost:8080`.

---

## 6. Work Log (2026-12-17)

- **S3 Profile Picture Upload (Option B — Production S3 + Presigned URL):**
  - **Infrastructure (`infrastructure/template.yaml`):** Added `AvatarsBucket` (`exam-system-avatars-${Environment}-${AWS::AccountId}`) with CORS (`GET`, `PUT`, `HEAD`) and a public `s3:GetObject` policy for `avatars/*`, passed `AVATARS_BUCKET` to Lambda, granted `AuthFunction` `s3:PutObject`, and added `POST /users/avatar-upload-url`.
  - **Backend (`backend/common/config.py`, `backend/auth/handler.py`):** Added `AVATARS_BUCKET` config, `get_avatar_upload_url` (`POST /users/avatar-upload-url`) using the regional S3 endpoint (`https://s3.ap-south-1.amazonaws.com`) to avoid `307` CORS preflight redirects, and allowed `avatarUrl` in `update_my_profile`.
  - **Frontend (`frontend/js/api.js`, `frontend/js/views/profileView.js`, `frontend/js/views/dashboardShell.js`):** Added `requestAvatarUploadUrl`, avatar preview, **Upload photo** / **Remove** controls, direct S3 `PUT` upload, and sidebar avatar display.
  - **Deployment:** Deployed to active stack `exam-system-dev` using `sam build -t infrastructure/template.yaml` and `sam deploy --stack-name exam-system-dev`.
