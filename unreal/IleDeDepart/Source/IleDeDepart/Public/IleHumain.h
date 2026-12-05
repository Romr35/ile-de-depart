// ============================================================
//  Base commune du joueur et des zombies : capsule, modèle Hunyuan
//  animé par code (FIleAnimHumain), ou un cylindre si le modèle
//  n'est pas encore importé.
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "IleModeles.h"
#include "IleHumain.generated.h"

class UPoseableMeshComponent;
class UStaticMeshComponent;

UCLASS(Abstract)
class ILEDEDEPART_API AIleHumain : public ACharacter
{
	GENERATED_BODY()

public:
	AIleHumain();

	// Charge le modèle /Game/Modeles/<Nom>/<Nom> (squelette avec os legL, legR, armL, armR, body)
	void ChoisirModele(const FString& Nom);

	// Taille d'un humain du jeu JS : 1,25 x 0,74 x 0,9 case
	static constexpr float TailleCm = 1.25f * 0.74f * 0.9f * IleConst::CaseCm;

protected:
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UPoseableMeshComponent> Corps;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UStaticMeshComponent> Remplacant;

	FIleAnimHumain Anim;
	float TempsMarche = 0.f;

	// Pose de marche simple (Player.syncModel du jeu JS) ; Frequence = foulées
	FPoseHumain PoseMarche(float DeltaSeconds, float Frequence = 12.f);
	bool Bouge() const;
};
