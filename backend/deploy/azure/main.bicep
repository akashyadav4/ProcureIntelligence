// PRISM backend on Azure Container Apps. Scope: one resource group.
// Plan and reasoning: backend/docs/azure.md. Settings: backend/deploy/profiles/azure.env.example. Steps: README.md in this folder.
//
// Two-phase first deploy: the apps need an image that is already in the registry, so deploy once with deployApps=false (creates the
// registry and everything else), run `az acr build`, then deploy again with deployApps=true. README.md has the commands.
//
// API versions below were written from recall and NOT looked up online (no network lookup was part of this task); `az bicep build`
// checks them against the resource types bundled with Bicep. Re-check each against Microsoft's reference before production use.

targetScope = 'resourceGroup'

// ------------------------------------------------------------------------------------------------------------------------ naming
@description('Short lowercase name used as a prefix for every resource (letters, digits, hyphen).')
@minLength(3)
@maxLength(12)
param baseName string

@description('Azure region. Decides data residency; the company chooses it.')
param location string = resourceGroup().location

@description('Tags put on every resource.')
param tags object = {}

// ----------------------------------------------------------------------------------------------------------------------- phases
@description('false: create everything except the three container apps and the seed job (first deploy, before an image exists). true: create them too.')
param deployApps bool = true

// ---------------------------------------------------------------------------------------------------------------------- registry
@description('true: create a Container Registry. false: use the existing registry named registryName.')
param createRegistry bool = true

@description('Registry name (5-50 lowercase letters and digits, globally unique). Empty: derived from baseName.')
param registryName string = ''

@description('Resource group of an EXISTING registry (only used when createRegistry is false).')
param registryResourceGroup string = resourceGroup().name

@allowed(['Basic', 'Standard', 'Premium'])
param registrySku string = 'Basic'

// ------------------------------------------------------------------------------------------------------------------------- image
@description('Repository name in the registry, as pushed by `az acr build -t <imageName>:<tag>`.')
param imageName string = 'procintel-api'

@description('Image tag to run. Use an immutable tag (a git SHA or a version), not "latest": a new tag is what rolls a new revision, and the old tag is the rollback.')
param imageTag string

@description('Qdrant image (same as backend/compose.yaml).')
param qdrantImage string = 'qdrant/qdrant:v1.19.2'

// ---------------------------------------------------------------------------------------------------------------------- network
@description('public: PostgreSQL has a public endpoint, SSL required, firewall allows only Azure services (and postgresAllowedIps). private: PostgreSQL gets no public endpoint; a VNet is created and the apps run inside it. public is the simplest safe default; private is what a security review usually asks for.')
@allowed(['public', 'private'])
param networkMode string = 'public'

@description('public mode only: extra client IPv4 addresses allowed through the PostgreSQL firewall (for example an admin workstation).')
param postgresAllowedIps array = []

@description('private mode: address space of the VNet.')
param vnetAddressSpace string = '10.40.0.0/16'
@description('private mode: subnet of the Container Apps environment (at least /23).')
param appsSubnetPrefix string = '10.40.0.0/23'
@description('private mode: delegated PostgreSQL subnet (/28 or larger).')
param dbSubnetPrefix string = '10.40.2.0/28'

// --------------------------------------------------------------------------------------------------------------------- database
@description('PostgreSQL major version (backend/compose.yaml runs 17).')
param postgresVersion string = '17'
@description('PostgreSQL compute SKU. docs/azure.md suggests 2 vCores as a starting point (an estimate, not measured).')
param postgresSku string = 'Standard_D2ds_v5'
@allowed(['Burstable', 'GeneralPurpose', 'MemoryOptimized'])
param postgresTier string = 'GeneralPurpose'
@description('Storage in GiB.')
param postgresStorageGb int = 128
@description('Point-in-time-restore window in days (7 to 35).')
@minValue(7)
@maxValue(35)
param postgresBackupDays int = 7
@description('Administrator login of the PostgreSQL server (not a secret).')
param dbAdminUser string = 'procintel'

// ------------------------------------------------------------------------------------------------------------------------ secrets
// No secret has a default. Each becomes a Key Vault secret; the container apps read it through a Key Vault reference.
@secure()
@description('PostgreSQL administrator password. Stored as Key Vault secret procintel-db-password; the full URL as procintel-db-url.')
param dbPassword string
@secure()
@description('Password of the first admin account (PROCINTEL_ADMIN_PASSWORD, first start only).')
param adminPassword string
@secure()
@description('Shared bearer token, 24+ characters (PROCINTEL_API_TOKEN). Empty string: no token is set.')
param apiToken string
@secure()
@description('Key of the answer model (PROCINTEL_LLM_API_KEY).')
param llmApiKey string
@secure()
@description('Key of the embedding model (PROCINTEL_EMBED_API_KEY).')
param embedApiKey string
@secure()
@description('API key for Qdrant (QDRANT__SERVICE__API_KEY on the Qdrant app and PROCINTEL_VECTOR_API_KEY on the backend). Empty string: Qdrant runs without a key (internal ingress only).')
param qdrantApiKey string
@secure()
@description('Databricks access token (PROCINTEL_DATABRICKS). Only read when databricksEnabled is true; pass an empty string otherwise.')
param databricksToken string

@description('Purge protection on the Key Vault. true is right for production; it also means a deleted vault name stays reserved for the retention period.')
param keyVaultPurgeProtection bool = true

// ------------------------------------------------------------------------------------------------------------------------- app settings
@description('First admin user name (PROCINTEL_ADMIN_USER, first start only).')
param adminUser string = 'admin'

@description('Allowed browser origins (PROCINTEL_CORS_ORIGINS), for example https://admin.example.com. Empty: not set.')
param corsOrigins string = ''

@description('LiteLLM model string of the answer model, e.g. azure/<deployment-name>.')
param llmModel string
@description('Base URL of the answer model endpoint, e.g. https://<resource>.openai.azure.com.')
param llmApiBase string
@description('LiteLLM model string of the embedding model, e.g. azure/<embedding-deployment>.')
param embedModel string
@description('Base URL of the embedding endpoint.')
param embedApiBase string
@description('Dimensions of the stored vectors (PROCINTEL_EMBED_DIM). Must equal what the existing vectors were built with, or they are rebuilt.')
param embedDim int = 256
@description('Optional cheaper model for background jobs (PROCINTEL_BATCH_MODEL). Empty: not set.')
param batchModel string = ''

@description('Read the data from Databricks instead of the copied database (PROCINTEL_DATA_SOURCE=databricks).')
param databricksEnabled bool = false
@description('Databricks workspace URL, e.g. https://<workspace>.cloud.databricks.com.')
param databricksHost string = ''
@description('Unity Catalog schema, <catalog>.<schema>.')
param databricksSchema string = ''
@description('SQL warehouse id. Empty: the first one.')
param databricksWarehouse string = ''

// --------------------------------------------------------------------------------------------------------------------------- sizing
@description('API: vCPU per replica, as a string (0.25 to 4).')
param apiCpu string = '1.0'
@description('API: memory per replica. Must pair with cpu: 2 GiB per vCPU on the consumption profile.')
param apiMemory string = '2Gi'
@description('API minimum replicas. 2 or more: docs/azure.md. NOTE azure.md limit no. 3: saved settings are per process; read it before running more than one.')
@minValue(1)
param apiMinReplicas int = 2
@minValue(1)
param apiMaxReplicas int = 6
@description('Concurrent HTTP requests per replica that add a replica. Model-bound calls take 10 to 40 s each, so keep it well under the 40-thread default of the framework (an estimate from docs/azure.md).')
param apiConcurrentRequests int = 20

param workerCpu string = '1.0'
param workerMemory string = '2Gi'
@minValue(1)
param workerMinReplicas int = 1
@minValue(1)
param workerMaxReplicas int = 1

param qdrantCpu string = '1.0'
param qdrantMemory string = '2Gi'

@description('The seed job (data load) vCPU / memory.')
param seedCpu string = '2.0'
param seedMemory string = '4Gi'
@description('Seed job time limit in seconds (the source is about 1 GB).')
param seedTimeoutSeconds int = 3600

@description('Quota (GiB) of each Azure Files share: appdata, seed, qdrant.')
param shareQuotaGb int = 100

// ============================================================================================================================ derived names
var suffix = take(uniqueString(resourceGroup().id), 6)
var compact = toLower(replace(baseName, '-', ''))
var acrName = empty(registryName) ? take('${compact}acr${suffix}', 50) : registryName
var kvName = take('kv-${baseName}-${suffix}', 24)
var pgName = toLower('${baseName}-pg-${suffix}')
var storageName = take('${compact}st${suffix}', 24)
var lawName = '${baseName}-logs'
var envName = '${baseName}-env'
var identityName = '${baseName}-id'
var qdrantAppName = '${baseName}-qdrant'
var apiAppName = '${baseName}-api'
var workerAppName = '${baseName}-worker'
var seedJobName = '${baseName}-seed'
var privateNet = networkMode == 'private'

// Built-in role: Key Vault Secrets User. NOT verified against the live role list (no Azure login was available when this was written).
var kvSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'

// ====================================================================================================================== identity, logs
resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: identityName
  location: location
  tags: tags
}

resource law 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: lawName
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

// ========================================================================================================================= registry
module registry 'modules/registry.bicep' = {
  name: 'registry'
  scope: resourceGroup(createRegistry ? resourceGroup().name : registryResourceGroup)
  params: {
    create: createRegistry
    name: acrName
    location: location
    sku: registrySku
    pullPrincipalId: identity.properties.principalId
    tags: tags
  }
}

// ========================================================================================================================== network
module network 'modules/network.bicep' = if (privateNet) {
  name: 'network'
  params: {
    baseName: baseName
    location: location
    addressSpace: vnetAddressSpace
    appsSubnetPrefix: appsSubnetPrefix
    dbSubnetPrefix: dbSubnetPrefix
    tags: tags
  }
}

// ======================================================================================================================== Key Vault
resource kv 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: kvName
  location: location
  tags: tags
  properties: {
    tenantId: tenant().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    enablePurgeProtection: keyVaultPurgeProtection ? true : null // the property cannot be set back to false once true
    publicNetworkAccess: 'Enabled' // the container apps reach it over the public endpoint; the data plane is still RBAC-only
  }
}

resource kvRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(kv.id, identity.id, kvSecretsUserRoleId)
  scope: kv
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', kvSecretsUserRoleId)
  }
}

// ======================================================================================================================= PostgreSQL
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: pgName
  location: location
  tags: tags
  sku: { name: postgresSku, tier: postgresTier }
  properties: {
    version: postgresVersion
    administratorLogin: dbAdminUser
    administratorLoginPassword: dbPassword
    storage: { storageSizeGB: postgresStorageGb }
    backup: { backupRetentionDays: postgresBackupDays, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
    authConfig: { activeDirectoryAuth: 'Disabled', passwordAuth: 'Enabled' }
    network: privateNet ? {
      delegatedSubnetResourceId: network!.outputs.dbSubnetId
      privateDnsZoneArmResourceId: network!.outputs.dnsZoneId
      publicNetworkAccess: 'Disabled'
    } : {
      publicNetworkAccess: 'Enabled'
    }
  }
}

resource pgDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: pg
  name: 'procintel'
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

// Require TLS (the connection string also says sslmode=require).
resource pgSsl 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: pg
  name: 'require_secure_transport'
  properties: { value: 'ON', source: 'user-override' }
  dependsOn: [pgDb]
}

// 0.0.0.0 - 0.0.0.0 is Azure's "allow Azure services" switch: ANY Azure tenant's service can reach the endpoint (the password still
// protects it). private mode removes this exposure.
resource pgAzureServices 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = if (!privateNet) {
  parent: pg
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
  dependsOn: [pgSsl]
}

@batchSize(1)
resource pgClientIps 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = [for (ip, i) in (privateNet ? [] : postgresAllowedIps): {
  parent: pg
  name: 'client-${i}'
  properties: { startIpAddress: ip, endIpAddress: ip }
  dependsOn: [pgAzureServices]
}]

// ========================================================================================================================== storage
resource st 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  tags: tags
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    // Shared-key access stays on: Container Apps mounts an Azure Files share with the account key (managed identity is not supported there).
    allowSharedKeyAccess: true
  }
}

resource files 'Microsoft.Storage/storageAccounts/fileServices@2023-05-01' = {
  parent: st
  name: 'default'
}

var shareNames = ['appdata', 'seed', 'qdrant']

resource shares 'Microsoft.Storage/storageAccounts/fileServices/shares@2023-05-01' = [for s in shareNames: {
  parent: files
  name: s
  properties: { shareQuota: shareQuotaGb, enabledProtocols: 'SMB' }
}]

// ============================================================================================================== Key Vault secrets
var dbUrl = 'postgresql://${uriComponent(dbAdminUser)}:${uriComponent(dbPassword)}@${pg.properties.fullyQualifiedDomainName}:5432/procintel?sslmode=require'

resource sDbUrl 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'procintel-db-url'
  properties: { value: dbUrl }
}
resource sDbPassword 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'procintel-db-password'
  properties: { value: dbPassword }
}
resource sAdminPassword 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'procintel-admin-password'
  properties: { value: adminPassword }
}
resource sApiToken 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(apiToken)) {
  parent: kv
  name: 'procintel-api-token'
  properties: { value: apiToken }
}
resource sLlmKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'procintel-llm-key'
  properties: { value: llmApiKey }
}
resource sEmbedKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'procintel-embed-key'
  properties: { value: embedApiKey }
}
resource sQdrantKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(qdrantApiKey)) {
  parent: kv
  name: 'procintel-qdrant-key'
  properties: { value: qdrantApiKey }
}
resource sDatabricks 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (databricksEnabled) {
  parent: kv
  name: 'procintel-databricks-token'
  properties: { value: databricksToken }
}

// ============================================================================================ Container Apps environment + storage
resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: envName
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: law.properties.customerId
        sharedKey: law.listKeys().primarySharedKey
      }
    }
    vnetConfiguration: privateNet ? {
      infrastructureSubnetId: network!.outputs.appsSubnetId
      internal: false // the API keeps a public HTTPS address; only the database path is private
    } : null
    zoneRedundant: false
  }
}

resource envStorage 'Microsoft.App/managedEnvironments/storages@2024-03-01' = [for (s, i) in shareNames: {
  parent: env
  name: s
  properties: {
    azureFile: {
      accountName: st.name
      accountKey: st.listKeys().keys[0].value
      shareName: s
      accessMode: s == 'seed' ? 'ReadOnly' : 'ReadWrite'
    }
  }
  dependsOn: [shares]
}]

// =================================================================================================================== shared pieces
var appVolumeOptions = 'uid=1001,gid=1001,file_mode=0770,dir_mode=0770,nobrl' // the image runs as uid 1001; UNVERIFIED mount options, see README
var image = '${registry.outputs.loginServer}/${imageName}:${imageTag}'
var registries = [{ server: registry.outputs.loginServer, identity: identity.id }]
var identityBlock = { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }

// Container-app secrets that point at Key Vault (the platform resolves them with the managed identity and sets the variables).
var secretsBase = [
  { name: 'db-url', keyVaultUrl: sDbUrl.properties.secretUri, identity: identity.id }
  { name: 'admin-password', keyVaultUrl: sAdminPassword.properties.secretUri, identity: identity.id }
  { name: 'llm-key', keyVaultUrl: sLlmKey.properties.secretUri, identity: identity.id }
  { name: 'embed-key', keyVaultUrl: sEmbedKey.properties.secretUri, identity: identity.id }
]
var secretsApiToken = empty(apiToken) ? [] : [{ name: 'api-token', keyVaultUrl: sApiToken!.properties.secretUri, identity: identity.id }]
var secretsQdrant = empty(qdrantApiKey) ? [] : [{ name: 'qdrant-key', keyVaultUrl: sQdrantKey!.properties.secretUri, identity: identity.id }]
var secretsDatabricks = databricksEnabled ? [{ name: 'databricks-token', keyVaultUrl: sDatabricks!.properties.secretUri, identity: identity.id }] : []
var appSecrets = concat(secretsBase, secretsApiToken, secretsQdrant, secretsDatabricks)

// Internal address of Qdrant inside the environment.
var qdrantUrl = 'https://${qdrantAppName}.internal.${env.properties.defaultDomain}'

// The settings of backend/deploy/profiles/azure.env.example, one list for the API, the worker and the seed job.
var envBase = [
  { name: 'PROCINTEL_DATA_DIR', value: '/data' }
  { name: 'PROCINTEL_DB_URL', secretRef: 'db-url' }
  { name: 'PROCINTEL_VECTOR_URL', value: qdrantUrl }
  { name: 'PROCINTEL_JOBS', value: 'external' }
  { name: 'PROCINTEL_DOCS', value: 'off' }
  { name: 'PROCINTEL_COOKIE_SECURE', value: '1' }
  { name: 'PROCINTEL_AUTH', value: 'local' }
  { name: 'PROCINTEL_ADMIN_USER', value: adminUser }
  { name: 'PROCINTEL_ADMIN_PASSWORD', secretRef: 'admin-password' }
  { name: 'PROCINTEL_LLM_MODEL', value: llmModel }
  { name: 'PROCINTEL_LLM_API_BASE', value: llmApiBase }
  { name: 'PROCINTEL_LLM_API_KEY', secretRef: 'llm-key' }
  { name: 'PROCINTEL_EMBED_MODEL', value: embedModel }
  { name: 'PROCINTEL_EMBED_API_BASE', value: embedApiBase }
  { name: 'PROCINTEL_EMBED_API_KEY', secretRef: 'embed-key' }
  { name: 'PROCINTEL_EMBED_DIM', value: string(embedDim) }
]
var envApiToken = empty(apiToken) ? [] : [{ name: 'PROCINTEL_API_TOKEN', secretRef: 'api-token' }]
var envQdrant = empty(qdrantApiKey) ? [] : [{ name: 'PROCINTEL_VECTOR_API_KEY', secretRef: 'qdrant-key' }]
var envCors = empty(corsOrigins) ? [] : [{ name: 'PROCINTEL_CORS_ORIGINS', value: corsOrigins }]
var envBatch = empty(batchModel) ? [] : [{ name: 'PROCINTEL_BATCH_MODEL', value: batchModel }]
var envDatabricks = databricksEnabled ? concat([
  { name: 'PROCINTEL_DATA_SOURCE', value: 'databricks' }
  { name: 'PROCINTEL_DATABRICKS_HOST', value: databricksHost }
  { name: 'PROCINTEL_DATABRICKS_SCHEMA', value: databricksSchema }
  { name: 'PROCINTEL_DATABRICKS_TOKEN', value: 'PROCINTEL_DATABRICKS' } // the NAME of the variable that holds the token
  { name: 'PROCINTEL_DATABRICKS', secretRef: 'databricks-token' }
], empty(databricksWarehouse) ? [] : [{ name: 'PROCINTEL_DATABRICKS_WAREHOUSE', value: databricksWarehouse }]) : []
var appEnv = concat(envBase, envApiToken, envQdrant, envCors, envBatch, envDatabricks)

var appData = [{ name: 'appdata', storageType: 'AzureFile', storageName: 'appdata', mountOptions: appVolumeOptions }]
var appMounts = [{ volumeName: 'appdata', mountPath: '/data' }]



// ======================================================================================================================== Qdrant app
resource qdrant 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: qdrantAppName
  location: location
  tags: tags
  identity: identityBlock
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: false
        targetPort: 6333
        transport: 'auto'
        allowInsecure: false
      }
      registries: []
      secrets: empty(qdrantApiKey) ? [] : secretsQdrant
    }
    template: {
      containers: [
        {
          name: 'qdrant'
          image: qdrantImage
          resources: { cpu: json(qdrantCpu), memory: qdrantMemory }
          env: empty(qdrantApiKey) ? [] : [{ name: 'QDRANT__SERVICE__API_KEY', secretRef: 'qdrant-key' }]
          volumeMounts: [{ volumeName: 'qdrant', mountPath: '/qdrant/storage' }]
          probes: [
            { type: 'Liveness', tcpSocket: { port: 6333 }, periodSeconds: 20, failureThreshold: 6 }
          ]
        }
      ]
      // One node: the volume is a single Azure Files share, so there is exactly one replica. Network file systems are not Qdrant's
      // recommended storage (see README, "Known risks").
      scale: { minReplicas: 1, maxReplicas: 1 }
      volumes: [{ name: 'qdrant', storageType: 'AzureFile', storageName: 'qdrant', mountOptions: 'nobrl' }]
    }
  }
  dependsOn: [envStorage, kvRole]
}

// ========================================================================================================================== API app
resource api 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: apiAppName
  location: location
  tags: tags
  identity: identityBlock
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 8000
        transport: 'auto'
        allowInsecure: false // HTTP is redirected to HTTPS
      }
      registries: registries
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'api'
          image: image
          resources: { cpu: json(apiCpu), memory: apiMemory }
          env: appEnv
          volumeMounts: appMounts
          probes: [
            { type: 'Startup', httpGet: { path: '/v1/health', port: 8000 }, initialDelaySeconds: 5, periodSeconds: 5, failureThreshold: 36 }
            { type: 'Readiness', httpGet: { path: '/v1/health', port: 8000 }, periodSeconds: 10, failureThreshold: 3 }
            { type: 'Liveness', httpGet: { path: '/v1/health', port: 8000 }, periodSeconds: 30, failureThreshold: 3 }
          ]
        }
      ]
      scale: {
        minReplicas: apiMinReplicas
        maxReplicas: apiMaxReplicas
        rules: [
          { name: 'http-concurrency', http: { metadata: { concurrentRequests: string(apiConcurrentRequests) } } }
        ]
      }
      volumes: appData
    }
  }
  dependsOn: [envStorage, kvRole, qdrant, pgDb, pgSsl]
}

// ======================================================================================================================= worker app
resource worker 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: workerAppName
  location: location
  tags: tags
  identity: identityBlock
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      registries: registries
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'worker'
          image: image
          command: ['python', '-m', 'procintel.jobs.worker']
          resources: { cpu: json(workerCpu), memory: workerMemory }
          env: appEnv
          volumeMounts: appMounts
        }
      ]
      // No scale rule: docs/azure.md names queue-length scaling as a later step, so this stays at the minimum.
      scale: { minReplicas: workerMinReplicas, maxReplicas: workerMaxReplicas }
      volumes: appData
    }
  }
  dependsOn: [envStorage, kvRole, qdrant, pgDb, pgSsl]
}

// ======================================================================================================================== seed job
// Manual one-off data load, the same steps as the `seed` service in backend/compose.yaml. Start it with `az containerapp job start`.
var seedScript = 'python -m procintel.core.db install && PROCINTEL_DATA_DIR=/seed python -m procintel.core.db copy-to-postgres --if-empty && python -m procintel.core.vector_index sync && mkdir -p /data/models && cp -n /seed/models/* /data/models/'

resource seed 'Microsoft.App/jobs@2024-03-01' = if (deployApps) {
  name: seedJobName
  location: location
  tags: tags
  identity: identityBlock
  properties: {
    environmentId: env.id
    configuration: {
      triggerType: 'Manual'
      replicaTimeout: seedTimeoutSeconds
      replicaRetryLimit: 0
      manualTriggerConfig: { parallelism: 1, replicaCompletionCount: 1 }
      registries: registries
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'seed'
          image: image
          command: ['sh', '-c']
          args: [seedScript]
          resources: { cpu: json(seedCpu), memory: seedMemory }
          env: appEnv
          volumeMounts: [
            { volumeName: 'appdata', mountPath: '/data' }
            { volumeName: 'seed', mountPath: '/seed' }
          ]
        }
      ]
      volumes: [
        { name: 'appdata', storageType: 'AzureFile', storageName: 'appdata', mountOptions: appVolumeOptions }
        { name: 'seed', storageType: 'AzureFile', storageName: 'seed', mountOptions: 'uid=1001,gid=1001,file_mode=0440,dir_mode=0550,nobrl' }
      ]
    }
  }
  dependsOn: [envStorage, kvRole, qdrant, pgDb, pgSsl]
}

// ========================================================================================================================== outputs
output apiUrl string = deployApps ? 'https://${api!.properties.configuration.ingress.fqdn}' : ''
output resourceGroupName string = resourceGroup().name
output registryName string = registry.outputs.name
output registryLoginServer string = registry.outputs.loginServer
output image string = image
output keyVaultName string = kv.name
output postgresServer string = pg.properties.fullyQualifiedDomainName
output storageAccountName string = st.name
output appdataShare string = 'appdata'
output seedShare string = 'seed'
output environmentName string = env.name
output apiAppName string = apiAppName
output workerAppName string = workerAppName
output qdrantAppName string = qdrantAppName
output seedJobName string = seedJobName
output identityName string = identity.name
output logAnalyticsWorkspace string = law.name
