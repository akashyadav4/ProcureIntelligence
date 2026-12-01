// Container Registry: create a new one, or use an existing one (possibly in another resource group), and let the identity pull from it.
// Deployed with `scope: resourceGroup(registryResourceGroup)` from main.bicep.

@description('true: create the registry. false: use the existing registry of this name.')
param create bool
@description('Registry name: 5-50 lowercase letters and digits, globally unique.')
param name string
param location string
@allowed(['Basic', 'Standard', 'Premium'])
param sku string = 'Basic'
@description('Object (principal) id of the managed identity that gets the AcrPull role.')
param pullPrincipalId string
param tags object = {}

// AcrPull built-in role. NOT verified against the live role list (no Azure login was available when this was written).
var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

// API version: recalled, not looked up online; the Bicep type definitions in the container accept it (see README, "Validation").
resource newAcr 'Microsoft.ContainerRegistry/registries@2023-07-01' = if (create) {
  name: name
  location: location
  tags: tags
  sku: { name: sku }
  properties: {
    adminUserEnabled: false // pulls use the managed identity, never the admin password
  }
}

resource existingAcr 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = if (!create) {
  name: name
}

var acrId = create ? newAcr!.id : existingAcr!.id

// Two assignments, one per case: a role assignment's scope cannot be a conditional expression.
resource pullNew 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (create) {
  name: guid(acrId, pullPrincipalId, acrPullRoleId)
  scope: newAcr
  properties: {
    principalId: pullPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
  }
}

resource pullExisting 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!create) {
  name: guid(acrId, pullPrincipalId, acrPullRoleId)
  scope: existingAcr
  properties: {
    principalId: pullPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
  }
}

output id string = acrId
output name string = name
output loginServer string = create ? newAcr!.properties.loginServer : existingAcr!.properties.loginServer
