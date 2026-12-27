# Reuse the account-wide GitHub OIDC provider. Never grant arbitrary shell sessions.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

resource "aws_ssm_document" "tunnel" {
  name            = "ColdGuard-K3s-Port"
  document_type   = "Session"
  document_format = "JSON"
  content = jsonencode({
    schemaVersion = "1.0"
    sessionType   = "Port"
    parameters = {
      portNumber      = { type = "String", allowedPattern = "^(443|6443)$" }
      localPortNumber = { type = "String", allowedPattern = "^(18443|16443)$" }
    }
    properties = {
      portNumber      = "{{ portNumber }}"
      localPortNumber = "{{ localPortNumber }}"
      type            = "LocalPortForwarding"
    }
  })
}

resource "aws_iam_role" "tunnel" {
  name = "coldguard-k3s-tunnel"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = [
            for ns in ["recette", "prod"] : "repo:ZakariaJaouhari@133804406/ColdGuard-DevOps@1511708458:environment:${ns}"
          ]
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "tunnel" {
  name = "k3s-port-forward"
  role = aws_iam_role.tunnel.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow", Action = "ssm:StartSession", Resource = aws_instance.node.arn
        Condition = { BoolIfExists = { "ssm:SessionDocumentAccessCheck" = "true" } }
      },
      {
        Effect = "Allow", Action = "ssm:StartSession", Resource = aws_ssm_document.tunnel.arn
      },
      {
        Effect = "Allow", Action = ["ssmmessages:OpenDataChannel", "ssm:TerminateSession"]
        Resource = "arn:aws:ssm:eu-north-1:${var.account_id}:session/*"
        Condition = { StringEquals = { "ssm:resourceTag/aws:ssmmessages:session-id" = "$${aws:userid}" } }
      }
    ]
  })
}

output "tunnel_role" {
  value = aws_iam_role.tunnel.arn
}
