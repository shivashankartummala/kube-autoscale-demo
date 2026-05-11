variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "name" {
  type    = string
  default = "kube-autoscale-demo"
}

variable "cluster_version" {
  type    = string
  default = "1.30"
}

variable "k8s_access_cidrs" {
  description = "CIDRs allowed to access EKS control plane endpoint"
  type        = list(string)
}

variable "node_min_size" {
  type    = number
  default = 1
}

variable "node_max_size" {
  type    = number
  default = 2
}

variable "node_desired_size" {
  type    = number
  default = 1
}

variable "karpenter_node_limit_cpu" {
  type    = string
  default = "24"
}

variable "karpenter_node_limit_memory" {
  type    = string
  default = "96Gi"
}
