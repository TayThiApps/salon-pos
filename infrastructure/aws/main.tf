provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = var.project_name
      ManagedBy = "terraform"
      ExpiresOn = var.expires_on # informational only; nothing acts on it
    }
  }
}

# ---------------------------------------------------------------------------
# Lookups (read-only, free)
# ---------------------------------------------------------------------------

data "aws_caller_identity" "current" {}

# Canonical Ubuntu 24.04 LTS, x86_64. Public AWS parameter, not a Marketplace listing.
data "aws_ssm_parameter" "ubuntu_ami" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

data "aws_ami" "ubuntu" {
  owners = ["099720109477"] # Canonical

  filter {
    name   = "image-id"
    values = [data.aws_ssm_parameter.ubuntu_ami.insecure_value]
  }
}

data "aws_ec2_instance_type" "this" {
  instance_type = var.instance_type
}

# Only AZs that actually offer the chosen instance type.
data "aws_ec2_instance_type_offerings" "this" {
  location_type = "availability-zone"

  filter {
    name   = "instance-type"
    values = [var.instance_type]
  }
}

locals {
  az = try(sort(data.aws_ec2_instance_type_offerings.this.locations)[0], null)
}

# ---------------------------------------------------------------------------
# Network: one VPC, one public subnet, internet gateway. No NAT, no endpoints.
# ---------------------------------------------------------------------------

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = "${var.project_name}-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "${var.project_name}-igw" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(var.vpc_cidr, 8, 0)
  availability_zone       = local.az
  map_public_ip_on_launch = false # the Elastic IP is the only public address

  tags = { Name = "${var.project_name}-public" }

  lifecycle {
    precondition {
      condition     = local.az != null
      error_message = "${var.instance_type} is not offered in any availability zone of ${var.aws_region} for this account."
    }
  }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = { Name = "${var.project_name}-public" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

# ---------------------------------------------------------------------------
# Security group: inbound HTTP and HTTPS only. No SSH, no database ports.
# ---------------------------------------------------------------------------

resource "aws_security_group" "web" {
  name        = "${var.project_name}-web"
  description = "Salon POS: inbound 80 and 443 only"
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${var.project_name}-web" }
}

resource "aws_vpc_security_group_ingress_rule" "http" {
  security_group_id = aws_security_group.web.id
  description       = "HTTP (redirects to HTTPS, ACME HTTP-01)"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.web.id
  description       = "HTTPS"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}

# Outbound web only: OS updates, container registries, Let's Encrypt, Systems Manager.
# DNS (VPC resolver) and Amazon Time Sync are not filtered by security groups.
resource "aws_vpc_security_group_egress_rule" "http" {
  security_group_id = aws_security_group.web.id
  description       = "Outbound HTTP (OS package mirrors)"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_egress_rule" "https" {
  security_group_id = aws_security_group.web.id
  description       = "Outbound HTTPS"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}

# ---------------------------------------------------------------------------
# IAM: Systems Manager Session Manager only
# ---------------------------------------------------------------------------

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "ssm" {
  name               = "${var.project_name}-ssm"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.ssm.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "ssm" {
  name = "${var.project_name}-ssm"
  role = aws_iam_role.ssm.name
}

# ---------------------------------------------------------------------------
# Storage: persistent encrypted data volume (separate from the instance root)
# ---------------------------------------------------------------------------

resource "aws_ebs_volume" "data" {
  availability_zone = aws_subnet.public.availability_zone
  type              = "gp3"
  size              = var.data_volume_gb
  encrypted         = true # AWS-managed aws/ebs key, no extra charge

  tags = { Name = "${var.project_name}-data" }
}

resource "aws_volume_attachment" "data" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.data.id
  instance_id = aws_instance.app.id

  # Makes the eventual terraform destroy clean. Has no effect before then.
  stop_instance_before_detaching = true
}

# ---------------------------------------------------------------------------
# Compute
# ---------------------------------------------------------------------------

resource "aws_instance" "app" {
  ami                         = data.aws_ssm_parameter.ubuntu_ami.insecure_value
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.web.id]
  iam_instance_profile        = aws_iam_instance_profile.ssm.name
  associate_public_ip_address = false # only the Elastic IP below
  monitoring                  = false # detailed monitoring is billed

  instance_initiated_shutdown_behavior = "stop"

  # Host preparation only (Docker, Compose, /data). No secrets, no hostname.
  user_data = templatefile("${path.module}/templates/user-data.sh.tftpl", {
    volume_id_nodash = replace(aws_ebs_volume.data.id, "-", "")
  })
  user_data_replace_on_change = false

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 1          # containers cannot reach instance credentials
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_gb
    encrypted             = true
    delete_on_termination = true

    tags = {
      Name    = "${var.project_name}-root"
      Project = var.project_name
    }
  }

  # Burstable types only: never allow surplus-credit charges.
  dynamic "credit_specification" {
    for_each = startswith(var.instance_type, "t") ? [1] : []

    content {
      cpu_credits = "standard"
    }
  }

  tags = { Name = "${var.project_name}-app" }

  lifecycle {
    # A newer AMI or an edited bootstrap script must never replace a running instance.
    ignore_changes = [ami, user_data]

    precondition {
      condition     = data.aws_ami.ubuntu.architecture == "x86_64"
      error_message = "The AMI must be x86_64 (amd64). Found ${data.aws_ami.ubuntu.architecture}."
    }

    precondition {
      condition     = contains(data.aws_ec2_instance_type.this.supported_architectures, "x86_64")
      error_message = "${var.instance_type} does not support x86_64."
    }
  }

  depends_on = [aws_internet_gateway.main]
}

# ---------------------------------------------------------------------------
# Elastic IP: the one public address (billed $0.005/h while it exists)
# ---------------------------------------------------------------------------

resource "aws_eip" "app" {
  domain = "vpc"

  tags = { Name = "${var.project_name}-eip" }

  depends_on = [aws_internet_gateway.main]
}

resource "aws_eip_association" "app" {
  instance_id   = aws_instance.app.id
  allocation_id = aws_eip.app.id
}
