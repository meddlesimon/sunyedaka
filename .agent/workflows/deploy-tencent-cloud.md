---
description: 部署项目到腾讯云 Lighthouse 服务器（Docker 容器方式）
---

# 腾讯云 Lighthouse 部署工作流

## 服务器信息

- **公网 IP**：118.25.186.95
- **登录用户**：ubuntu
- **SSH 密钥**：项目根目录下的 `lighthouse.pem`（如果当前项目没有，去 `/Users/a1-6/Desktop/antigravity测试文件/sunyedaka/sunyedaka/lighthouse.pem` 复制）
- **地域**：ap-shanghai
- **实例 ID**：lhins-3f04uzoo

## 已占用端口（禁止使用）

| 端口 | 容器名 | 说明 |
|------|--------|------|
| 8080 | banxue | 班学密码生成器 |
| 8081 | zhuboceshi | 直播质检系统 |
| 8082 | attendance | 打卡系统旧版 |
| 8083 | laoxueyuan | 老学员系统 |
| 8084 | sunyedaka | 打卡系统新版（GPS 版） |

## 部署步骤

### 1. 【必须先问用户】确认端口和项目信息

> **⚠️ 这一步是阻塞步骤，必须等用户回复后才能继续后续所有步骤。不要自动跳过！**

先列出当前已占用的端口（见上方表格），然后**明确询问用户**：

1. **「你想用哪个端口？」** — 告诉用户哪些端口已被占用，让用户选一个空闲端口
2. **「请在腾讯云防火墙控制台放行这个端口后告诉我」** — 等用户确认防火墙已放行
3. **项目名称** — 如果用户未指定，从项目目录名推断并确认
4. **容器内端口** — 查看项目 Dockerfile 中的 EXPOSE 或 ENV PORT

**在用户明确回复端口号 + 确认防火墙已放行之前，绝对不要执行后续步骤。**

### 2. 查找 SSH 密钥

// turbo
在项目目录或上级目录查找 `lighthouse.pem` 文件。如果找不到，提示用户提供。

### 3. 设置密钥权限

// turbo
```bash
chmod 600 <pem文件路径>
```

### 4. 验证 SSH 连接 + 检查现有容器

// turbo
```bash
ssh -i <pem文件路径> -o StrictHostKeyChecking=no -o ConnectTimeout=10 ubuntu@118.25.186.95 "docker ps --format 'table {{.Names}}\t{{.Ports}}\t{{.Status}}'"
```

确认：
- SSH 连接成功
- 已有容器都在正常运行
- 目标端口未被占用

### 5. 上传代码到服务器

// turbo
```bash
rsync -avz \
  --exclude='node_modules' \
  --exclude='.git' \
  --exclude='data' \
  --exclude='dist' \
  --exclude='*.pem' \
  --exclude='.next' \
  -e "ssh -i <pem文件路径> -o StrictHostKeyChecking=no" \
  <项目本地路径>/ ubuntu@118.25.186.95:/tmp/<项目名>_deploy/
```

如果有 `.env` 文件上传失败（macOS 权限问题），用 SSH 远程创建：
```bash
ssh ... ubuntu@118.25.186.95 "cat > /tmp/<项目名>_deploy/<.env路径> << 'EOF'
<.env 内容>
EOF"
```

### 6. 移动到正式目录

// turbo
```bash
ssh ... ubuntu@118.25.186.95 "sudo mv /tmp/<项目名>_deploy /root/<项目名>_$(date +%Y%m%d%H%M%S)"
```

### 7. Docker 构建镜像

```bash
ssh ... ubuntu@118.25.186.95 "sudo docker build -t <镜像名>:latest /root/<项目名>_<时间戳>/"
```

注意：这一步可能需要几分钟，使用后台命令执行并监控。

### 8. 启动容器

```bash
ssh ... ubuntu@118.25.186.95 "sudo docker run -d \
  --name <容器名> \
  -p <宿主机端口>:<容器内端口> \
  -v /data/<项目名>:/app/data \
  --restart unless-stopped \
  <镜像名>:latest"
```

### 9. 验证部署

// turbo
```bash
ssh ... ubuntu@118.25.186.95 "sleep 3 && curl -s -o /dev/null -w 'HTTP %{http_code}' http://localhost:<宿主机端口>/ && echo '' && sudo docker logs <容器名> --tail 10"
```

- HTTP 200 = 部署成功
- 检查日志有无报错

### 10. 告知用户访问地址

外网访问地址：`http://118.25.186.95:<宿主机端口>`

提醒用户：
- 如果端口未在腾讯云防火墙中放行，需要去控制台手动添加规则（TCP / 端口 / 0.0.0.0/0）

## 更新已有容器

如果是更新已有项目（不是新部署），流程稍有不同：

1. 上传新代码（同上步骤 5-6）
2. 构建新镜像（同上步骤 7）
3. 停止并删除旧容器：
   ```bash
   sudo docker stop <容器名> && sudo docker rm <容器名>
   ```
4. 用新镜像启动（同上步骤 8，保持相同的挂载和端口配置）
5. 验证（同上步骤 9）

**数据不会丢失**，因为数据库在宿主机的 `/data/<项目名>` 目录下，与容器无关。

## 回滚

如果新版本有问题，可以用旧镜像回滚：
```bash
# 查看所有镜像
sudo docker images

# 停掉问题容器
sudo docker stop <容器名> && sudo docker rm <容器名>

# 用旧镜像重新启动
sudo docker run -d --name <容器名> ... <旧镜像ID>
```

## 注意事项

1. **绝对不要动** banxue 和 zhuboceshi 容器
2. **数据持久化**：所有项目必须用 `-v /data/<项目名>:/app/data` 挂载数据目录
3. **Next.js 项目**：Dockerfile 中需要 `ENV HOSTNAME="0.0.0.0"`
4. **端口冲突**：部署前一定要用 `docker ps` 确认端口未被占用
