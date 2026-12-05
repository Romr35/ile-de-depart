#include "IleJoueur.h"
#include "IleDeDepart.h"
#include "IleTerrain.h"
#include "IleZombie.h"
#include "Camera/CameraComponent.h"
#include "Camera/PlayerCameraManager.h"
#include "Components/CapsuleComponent.h"
#include "EngineUtils.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "InputAction.h"
#include "InputMappingContext.h"
#include "InputModifiers.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Kismet/GameplayStatics.h"

using namespace IleConst;

namespace
{
	const float PorteeCoup = PxVersCm(52.f);      // CONFIG.HARVEST_RANGE
	const float DelaiCoup = 0.28f;                // CONFIG.HARVEST_COOLDOWN
	const int32 DegatsHache = 6;                  // hache rouillée (le jeu JS : arme + base + équipement)
}

AIleJoueur::AIleJoueur()
{
	Bras = CreateDefaultSubobject<USpringArmComponent>(TEXT("Bras"));
	Bras->SetupAttachment(GetCapsuleComponent());
	Bras->TargetArmLength = 13.f * CaseCm;        // CONFIG.CAMERA_DISTANCE
	Bras->bUsePawnControlRotation = true;
	Bras->bDoCollisionTest = false;               // comme le jeu JS : la caméra passe au-dessus du relief
	Bras->bEnableCameraLag = true;
	Bras->CameraLagSpeed = 8.f;                   // CONFIG.CAMERA_LERP

	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(Bras, USpringArmComponent::SocketName);
	Camera->SetFieldOfView(55.f);

	GetCharacterMovement()->MaxWalkSpeed = PxVersCm(170.f);   // CONFIG.PLAYER_SPEED
	GetCharacterMovement()->MaxAcceleration = 8000.f;
	GetCharacterMovement()->BrakingDecelerationWalking = 8000.f;
}

void AIleJoueur::BeginPlay()
{
	Super::BeginPlay();
	ChoisirModele(TEXT("soldier"));

	if (APlayerController* Pc = Cast<APlayerController>(GetController()))
	{
		Pc->SetControlRotation(FRotator(-FMath::RadiansToDegrees(0.9f), 0, 0));   // CONFIG.CAMERA_PITCH
		Pc->bShowMouseCursor = true;
		FInputModeGameAndUI Mode;
		Mode.SetHideCursorDuringCapture(false);
		Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
		Pc->SetInputMode(Mode);
		if (Pc->PlayerCameraManager)
		{
			Pc->PlayerCameraManager->ViewPitchMin = -85.f;
			Pc->PlayerCameraManager->ViewPitchMax = -8.f;
		}
	}
	Dire(TEXT("Bienvenue sur l'île de départ. ZQSD pour bouger, E pour récolter et frapper."), 6.f);
}

// ---------- Touches ----------
void AIleJoueur::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
	Super::SetupPlayerInputComponent(PlayerInputComponent);

	Touches = NewObject<UInputMappingContext>(this, TEXT("TouchesIle"));
	ActionBouger = NewObject<UInputAction>(this, TEXT("Bouger"));
	ActionBouger->ValueType = EInputActionValueType::Axis2D;
	ActionRegarder = NewObject<UInputAction>(this, TEXT("Regarder"));
	ActionRegarder->ValueType = EInputActionValueType::Axis2D;
	ActionZoom = NewObject<UInputAction>(this, TEXT("Zoom"));
	ActionZoom->ValueType = EInputActionValueType::Axis1D;
	ActionFrapper = NewObject<UInputAction>(this, TEXT("Frapper"));
	ActionFrapper->ValueType = EInputActionValueType::Boolean;

	// Déplacement : X = droite, Y = avant. ZQSD (AZERTY), WASD (QWERTY) et flèches, comme le jeu JS
	auto Cle = [this](UInputAction* Action, const FKey& Touche, bool bAvant, bool bInverse)
	{
		FEnhancedActionKeyMapping& M = Touches->MapKey(Action, Touche);
		if (bAvant) M.Modifiers.Add(NewObject<UInputModifierSwizzleAxis>(Touches));   // X -> Y
		if (bInverse) M.Modifiers.Add(NewObject<UInputModifierNegate>(Touches));
	};
	for (const FKey& K : { EKeys::Z, EKeys::W, EKeys::Up }) Cle(ActionBouger, K, true, false);
	for (const FKey& K : { EKeys::S, EKeys::Down }) Cle(ActionBouger, K, true, true);
	for (const FKey& K : { EKeys::D, EKeys::Right }) Cle(ActionBouger, K, false, false);
	for (const FKey& K : { EKeys::Q, EKeys::A, EKeys::Left }) Cle(ActionBouger, K, false, true);
	Touches->MapKey(ActionRegarder, EKeys::Mouse2D);
	Touches->MapKey(ActionZoom, EKeys::MouseWheelAxis);
	Touches->MapKey(ActionFrapper, EKeys::E);
	Touches->MapKey(ActionFrapper, EKeys::SpaceBar);

	if (APlayerController* Pc = Cast<APlayerController>(GetController()))
		if (UEnhancedInputLocalPlayerSubsystem* Sys = ULocalPlayer::GetSubsystem<UEnhancedInputLocalPlayerSubsystem>(Pc->GetLocalPlayer()))
			Sys->AddMappingContext(Touches, 0);

	if (UEnhancedInputComponent* Eic = Cast<UEnhancedInputComponent>(PlayerInputComponent))
	{
		Eic->BindAction(ActionBouger, ETriggerEvent::Triggered, this, &AIleJoueur::Bouger);
		Eic->BindAction(ActionRegarder, ETriggerEvent::Triggered, this, &AIleJoueur::Regarder);
		Eic->BindAction(ActionZoom, ETriggerEvent::Triggered, this, &AIleJoueur::Zoomer);
		Eic->BindAction(ActionFrapper, ETriggerEvent::Triggered, this, &AIleJoueur::Frapper);   // maintenir E
	}
	else
	{
		UE_LOG(LogIle, Error, TEXT("Enhanced Input absent : vérifier Config/DefaultInput.ini"));
	}
}

void AIleJoueur::Bouger(const FInputActionValue& Valeur)
{
	const FVector2D V = Valeur.Get<FVector2D>();
	if (!Controller) return;
	const FRotator Lacet(0, Controller->GetControlRotation().Yaw, 0);   // relatif à la caméra
	AddMovementInput(FRotationMatrix(Lacet).GetUnitAxis(EAxis::X), V.Y);
	AddMovementInput(FRotationMatrix(Lacet).GetUnitAxis(EAxis::Y), V.X);
}

void AIleJoueur::Regarder(const FInputActionValue& Valeur)
{
	// Clic + glisser pour tourner la caméra (la souris reste libre sinon)
	APlayerController* Pc = Cast<APlayerController>(GetController());
	if (!Pc || !Pc->IsInputKeyDown(EKeys::LeftMouseButton)) return;
	const FVector2D V = Valeur.Get<FVector2D>();
	AddControllerYawInput(V.X * 0.6f);
	AddControllerPitchInput(V.Y * 0.4f);
}

void AIleJoueur::Zoomer(const FInputActionValue& Valeur)
{
	const float V = Valeur.Get<float>();
	Bras->TargetArmLength = FMath::Clamp(Bras->TargetArmLength - V * CaseCm, 5.f * CaseCm, 30.f * CaseCm);   // CAMERA_MIN / MAX
}

// ---------- Récolte et combat ----------
AIleTerrain* AIleJoueur::Terrain() const
{
	for (TActorIterator<AIleTerrain> It(GetWorld()); It; ++It) return *It;
	return nullptr;
}

void AIleJoueur::ChercherCible()
{
	ZombieCible = nullptr;
	CaseCible = FIntPoint(-1, -1);
	Invite.Reset();
	const FVector Ici = GetActorLocation();

	// D'abord un zombie à portée
	float Meilleur = PorteeCoup;
	for (TActorIterator<AIleZombie> It(GetWorld()); It; ++It)
	{
		if (!It->EstVivant()) continue;
		const float D = FVector::Dist2D(Ici, It->GetActorLocation());
		if (D < Meilleur) { Meilleur = D; ZombieCible = *It; }
	}
	if (AIleZombie* Z = ZombieCible.Get())
	{
		Invite = FString::Printf(TEXT("[E] Frapper %s (%d/%d)"), *Z->NomAffiche(), Z->Pv, Z->PvMax);
		return;
	}

	// Sinon l'objet le plus proche (arbre, rocher, filon...)
	AIleTerrain* T = Terrain();
	if (!T || !T->Monde) return;
	const FIleMonde& M = *T->Monde;
	const int32 Cx = FMath::FloorToInt(Ici.X / CaseCm), Cy = FMath::FloorToInt(Ici.Y / CaseCm);
	Meilleur = PorteeCoup;
	for (int32 Y = Cy - 2; Y <= Cy + 2; Y++)
	{
		for (int32 X = Cx - 2; X <= Cx + 2; X++)
		{
			if (M.Objet(X, Y) == EObjet::Aucun) continue;
			const float D = FVector::Dist2D(Ici, T->PositionCase(X, Y));
			if (D < Meilleur) { Meilleur = D; CaseCible = FIntPoint(X, Y); }
		}
	}
	if (CaseCible.X >= 0)
	{
		const int32 I = M.Idx(CaseCible.X, CaseCible.Y);
		const FInfoObjet& Info = InfoObjet(M.Objet(CaseCible.X, CaseCible.Y));
		Invite = FString::Printf(TEXT("[E] Récolter : %s (%d/%d)"), Info.Nom, M.ObjetPv[I], Info.Pv);
	}
}

void AIleJoueur::Frapper(const FInputActionValue& Valeur)
{
	if (Recharge > 0.f) return;
	AIleZombie* Z = ZombieCible.Get();
	AIleTerrain* T = Terrain();
	const bool bObjet = CaseCible.X >= 0 && T && T->Monde;
	if (!Z && !bObjet) return;

	Recharge = DelaiCoup;
	CoupT = 0.2f;
	const FVector Vers = (Z ? Z->GetActorLocation() : T->PositionCase(CaseCible.X, CaseCible.Y)) - GetActorLocation();
	SetActorRotation(FRotator(0, Vers.Rotation().Yaw, 0));   // se tourner vers la cible

	if (Z)
	{
		Z->Blesser(DegatsHache, this);
		return;
	}
	FIleMonde& M = *T->Monde;
	const int32 I = M.Idx(CaseCible.X, CaseCible.Y);
	const EObjet O = M.Objet(CaseCible.X, CaseCible.Y);
	T->SecouerObjet(CaseCible.X, CaseCible.Y);
	if (M.ObjetPv[I] > 1)
	{
		M.ObjetPv[I]--;
		return;
	}
	const FInfoObjet& Info = InfoObjet(O);
	const int32 N = FMath::RandRange(Info.Min, Info.Max);
	Gagner(Info.Ressource, N);
	M.RetirerObjet(CaseCible.X, CaseCible.Y);
	T->CacherObjet(CaseCible.X, CaseCible.Y);
}

void AIleJoueur::Gagner(const FString& Cle, int32 N)
{
	if (N <= 0) return;
	Ressources.FindOrAdd(Cle) += N;
	Dire(FString::Printf(TEXT("+%d %s"), N, *NomRessource(Cle).ToString()), 1.5f);
}

void AIleJoueur::Blesser(int32 Degats)
{
	Pv -= Degats;
	if (Pv > 0) return;
	// Pas encore de transformation en zombie ni d'héritage (à porter) : on se relève au départ
	Pv = PvMax;
	SetActorLocation(PointDeDepart, false, nullptr, ETeleportType::TeleportPhysics);
	Dire(TEXT("Tu es tombé… Tu te relèves au point de départ."), 4.f);
}

void AIleJoueur::Dire(const FString& Texte, float Duree)
{
	Message = Texte;
	MessageT = Duree;
}

void AIleJoueur::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	Recharge = FMath::Max(0.f, Recharge - DeltaSeconds);
	CoupT = FMath::Max(0.f, CoupT - DeltaSeconds);
	MessageT = FMath::Max(0.f, MessageT - DeltaSeconds);
	ChercherCible();

	FPoseHumain Pose = PoseMarche(DeltaSeconds);
	if (CoupT > 0.f) Pose.BrasD = -0.4f - 2.2f * (CoupT / 0.2f);   // bras levé puis abaissé
	Anim.Appliquer(Pose);
}
