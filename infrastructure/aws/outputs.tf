output "aws_account_id" {
  description = "Account the plan ran against. Check it matches the Free Plan account before apply."
  value       = data.aws_caller_identity.current.account_id
}

output "instance_id" {
  description = "EC2 instance ID (target for Session Manager)."
  value       = aws_instance.app.id
}

output "availability_zone" {
  description = "AZ of the instance and the data volume."
  value       = aws_subnet.public.availability_zone
}

output "public_ip" {
  description = "Elastic IP of the demo."
  value       = aws_eip.app.public_ip
}

output "sslip_hostname" {
  description = "Temporary free hostname derived from the Elastic IP (decision D1). Baked into the app image at build time."
  value       = "${replace(aws_eip.app.public_ip, ".", "-")}.sslip.io"
}

output "data_volume_id" {
  description = "Persistent EBS data volume (mounted at /data)."
  value       = aws_ebs_volume.data.id
}

output "image_build_platform" {
  description = "Platform the app image must be built for. Apple Silicon Macs build arm64 by default."
  value       = "linux/amd64"
}

output "ssm_session_command" {
  description = "Open a shell on the instance (no SSH)."
  value       = "aws ssm start-session --region ${var.aws_region} --target ${aws_instance.app.id}"
}

output "ssm_port_forward_command" {
  description = "Forward instance loopback port 8000 (Supabase gateway / Studio when enabled) to localhost."
  value       = "aws ssm start-session --region ${var.aws_region} --target ${aws_instance.app.id} --document-name AWS-StartPortForwardingSession --parameters '{\"portNumber\":[\"8000\"],\"localPortNumber\":[\"8000\"]}'"
}
