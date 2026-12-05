// ============================================================
//  Un zombie (portage simplifié de js/zombies.js) : il erre, te repère
//  (aggroRange), te poursuit, te mord, meurt et réapparaît plus loin.
//  Pas encore porté : groupes, bruit, nuit, sièges, hordes, gaz, cris.
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "IleHumain.h"
#include "IleZombie.generated.h"

class AIleJoueur;
class AIleTerrain;

UENUM()
enum class ETypeZombie : uint8
{
	Rodeur, Coureur, Gonfle, Hurleur, Armure
};

UCLASS()
class ILEDEDEPART_API AIleZombie : public AIleHumain
{
	GENERATED_BODY()

public:
	AIleZombie();

	// Numéro du zombie : il décide du type et de l'ancienne vie (comme le jeu JS)
	void Preparer(int32 InId, AIleTerrain* InTerrain);

	virtual void Tick(float DeltaSeconds) override;

	void Blesser(int32 Degats, AIleJoueur* Par);
	bool EstVivant() const { return bVivant; }
	FString NomAffiche() const;

	int32 Pv = 30;
	int32 PvMax = 30;
	ETypeZombie Type = ETypeZombie::Rodeur;
	FString Vie;              // ancienne vie (postman, doctor, police...) ou vide

private:
	void Errer(float DeltaSeconds);
	void Mourir(AIleJoueur* Par);
	void Reapparaitre();

	int32 Id = 0;
	TWeakObjectPtr<AIleTerrain> Terrain;
	bool bVivant = true;
	bool bPoursuit = false;
	float Mort = 0.f;          // animation de chute (1 -> 0)
	float Retour = 0.f;        // secondes avant de réapparaître
	float AttaqueT = 0.f;      // élan de la morsure (0,3 -> 0)
	float Recharge = 0.f;
	float ErrerT = 0.f;
	FVector DirErrance = FVector::ZeroVector;
	float Pulse = 0.f;         // grossit un instant quand on le frappe
};
