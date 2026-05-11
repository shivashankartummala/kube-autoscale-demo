# kube-autoscale-demo

Terraform-first, script-driven Kubernetes autoscaling demo on AWS EKS.

## What This Demo Shows

1. Baseline stress (no autoscaling): app slows, queue depth grows.
2. Pod autoscaling:
   - Service A via HPA (CPU+memory)
   - Service B via KEDA (`aws-sqs-queue`)
3. Node autoscaling via Karpenter with heterogeneous Spot instances.

## Prerequisites

```bash
./scripts/install-tools.sh
aws configure
```

## Phase 0: Infrastructure Setup

```bash
cd infra/terraform
cat > terraform.tfvars <<TFVARS
aws_region = "us-east-1"
name = "kube-autoscale-demo"
k8s_access_cidrs = ["<YOUR_PUBLIC_CIDR>/32"]
node_min_size = 1
node_desired_size = 1
node_max_size = 2
TFVARS

terraform init
terraform apply
```

Configure kubeconfig:

```bash
cd ../..
./scripts/configure-kubeconfig.sh
```

## Build and Push Images

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=us-east-1

aws ecr create-repository --repository-name kube-autoscale-demo-service-a || true
aws ecr create-repository --repository-name kube-autoscale-demo-service-b || true

ECR_A=$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/kube-autoscale-demo-service-a
ECR_B=$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/kube-autoscale-demo-service-b

aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

docker build -t $ECR_A:latest apps/service-a-fastapi
docker build -t $ECR_B:latest apps/service-b-node-worker
docker push $ECR_A:latest
docker push $ECR_B:latest
```

## Patch Runtime Placeholders

```bash
SERVICE_A_IRSA=$(terraform -chdir=infra/terraform output -raw service_a_irsa_role_arn)
SERVICE_B_IRSA=$(terraform -chdir=infra/terraform output -raw service_b_irsa_role_arn)
SQS_URL=$(terraform -chdir=infra/terraform output -raw sqs_queue_url)
KARP_NODE_ROLE=$(terraform -chdir=infra/terraform output -raw karpenter_node_role_name)

sed -i '' "s|REPLACE_SERVICE_A_IRSA_ARN|$SERVICE_A_IRSA|g" k8s/base/serviceaccounts.yaml
sed -i '' "s|REPLACE_SERVICE_B_IRSA_ARN|$SERVICE_B_IRSA|g" k8s/base/serviceaccounts.yaml
sed -i '' "s|REPLACE_SQS_QUEUE_URL|$SQS_URL|g" k8s/base/service-a.yaml
sed -i '' "s|REPLACE_SQS_QUEUE_URL|$SQS_URL|g" k8s/base/service-b.yaml
sed -i '' "s|REPLACE_SQS_QUEUE_URL|$SQS_URL|g" k8s/autoscaling/service-b-keda.yaml
sed -i '' "s|REPLACE_KARPENTER_NODE_ROLE_NAME|$KARP_NODE_ROLE|g" k8s/karpenter/ec2nodeclass.yaml
sed -i '' "s|REPLACE_SERVICE_A_IMAGE|$ECR_A:latest|g" k8s/base/service-a.yaml
sed -i '' "s|REPLACE_SERVICE_B_IMAGE|$ECR_B:latest|g" k8s/base/service-b.yaml
```

## Phase 1: Deploy Baseline App (No Autoscaling)

```bash
kubectl apply -f k8s/base/namespace.yaml
kubectl apply -f k8s/base/serviceaccounts.yaml
kubectl apply -f k8s/base/service-a.yaml
kubectl apply -f k8s/base/service-b.yaml
kubectl get pods -n apps -w
```

## Phase 2/3: Run Baseline Stress

```bash
kubectl apply -f k8s/loadtest/k6-job.yaml
kubectl logs -n apps job/k6-load-test -f
kubectl get pods -n apps -w
watch -n 3 "aws sqs get-queue-attributes --queue-url $SQS_URL --attribute-names ApproximateNumberOfMessages"
```

## Phase 4: Enable Pod Autoscaling

```bash
kubectl apply -f k8s/autoscaling/service-a-hpa.yaml
kubectl apply -f k8s/autoscaling/service-b-keda.yaml
kubectl get hpa -n apps -w
kubectl get scaledobject -n apps -w
```

Run load again:

```bash
kubectl delete job -n apps k6-load-test --ignore-not-found
kubectl apply -f k8s/loadtest/k6-job.yaml
kubectl get deploy -n apps -w
```

## Phase 5: Enable Karpenter Node Autoscaling

```bash
kubectl apply -f k8s/karpenter/ec2nodeclass.yaml
kubectl apply -f k8s/karpenter/nodepool.yaml
```

Force node scale-out:

```bash
kubectl apply -f k8s/karpenter/stress-deployment.yaml
kubectl get pods -n apps -w
kubectl get nodes -w
kubectl logs -n karpenter deploy/karpenter -f
```

Force consolidation:

```bash
kubectl delete -f k8s/karpenter/stress-deployment.yaml
kubectl get nodes -w
```

## Cleanup

```bash
kubectl delete namespace apps --ignore-not-found
terraform -chdir=infra/terraform destroy
```

## Notes

- IRSA/IAM policies are dynamically generated; no hardcoded account ARNs.
- Karpenter uses `NodePool` + `EC2NodeClass` with Spot heterogeneous families (`c5`, `m5`, `t3`).
- Cost optimized defaults are set for demo usage.
