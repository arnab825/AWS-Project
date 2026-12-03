param(
  [Parameter(Mandatory=$true)][string]$BucketName,
  [Parameter(Mandatory=$true)][string]$DistributionId
)

$ErrorActionPreference = "Stop"

Write-Host "Building Tailwind CSS v4..."
npm run css:build

Write-Host "Syncing frontend/ to s3://$BucketName ..."
aws s3 sync ./frontend "s3://$BucketName" --delete

Write-Host "Creating CloudFront invalidation..."
aws cloudfront create-invalidation --distribution-id $DistributionId --paths "/*"

Write-Host "Frontend deployment complete."
